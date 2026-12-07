<?php
/**
 * Publishing LeadMaker articles: terms.list, media.sideload and post.publish / update /
 * unpublish / delete (docs/plans/wp-connector/07-publishing.md).
 *
 * Only blog posts (post type "post"), and only posts LeadMaker created: each carries the
 * article's ID in _lmc_article_id, and update, unpublish and delete refuse any other post.
 * Delete moves the post to the trash, never deletes it for good.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Posts, images and terms for LeadMaker articles.
 */
final class Post_Ops {

	const ARTICLE_META = '_lmc_article_id';
	const SOURCE_META  = '_lmc_source';

	/** Largest image LeadMaker sends, in bytes. */
	const MAX_IMAGE = 10485760;

	/** Image types the media library accepts from LeadMaker. */
	const MIMES = array(
		'jpg|jpeg|jpe' => 'image/jpeg',
		'png'          => 'image/png',
		'gif'          => 'image/gif',
		'webp'         => 'image/webp',
		'avif'         => 'image/avif',
	);

	/**
	 * Terms.list: the site's categories or tags.
	 *
	 * @param array $args taxonomy ('category' or 'post_tag').
	 * @return array|\WP_Error
	 */
	public static function terms_list( $args ) {
		$taxonomy = isset( $args['taxonomy'] ) ? (string) $args['taxonomy'] : 'category';
		if ( ! in_array( $taxonomy, array( 'category', 'post_tag' ), true ) ) {
			return self::invalid( 'Unknown taxonomy.' );
		}
		$terms = get_terms(
			array(
				'taxonomy'   => $taxonomy,
				'hide_empty' => false,
				'number'     => 500,
				'orderby'    => 'name',
			)
		);
		if ( is_wp_error( $terms ) ) {
			return $terms;
		}
		$out = array();
		foreach ( $terms as $term ) {
			$out[] = array(
				'id'     => (int) $term->term_id,
				'name'   => html_entity_decode( $term->name, ENT_QUOTES, 'UTF-8' ),
				'slug'   => $term->slug,
				'parent' => (int) $term->parent,
				'count'  => (int) $term->count,
			);
		}
		return array(
			'taxonomy' => $taxonomy,
			'terms'    => $out,
			'default'  => 'category' === $taxonomy ? (int) get_option( 'default_category' ) : null,
		);
	}

	/**
	 * Media.sideload: copy one image from LeadMaker's storage into the media library.
	 *
	 * Only from the hosts LeadMaker named when the site connected; only images up to 10 MB.
	 * The same image (same source_key) is imported once: later sends get the same attachment.
	 *
	 * @param array $args url, source_key, filename, alt, title.
	 * @return array|\WP_Error
	 */
	public static function media_sideload( $args ) {
		$url = isset( $args['url'] ) ? esc_url_raw( (string) $args['url'], array( 'https' ) ) : '';
		$key = isset( $args['source_key'] ) ? strtolower( (string) $args['source_key'] ) : '';
		$alt = isset( $args['alt'] ) ? sanitize_text_field( (string) $args['alt'] ) : '';
		if ( '' === $url || 1 !== preg_match( '/^[0-9a-f]{16,64}$/', $key ) ) {
			return self::invalid( 'An image address and its key are required.' );
		}
		if ( ! current_user_can( 'upload_files' ) ) {
			return new \WP_Error( 'forbidden', 'The connected user can’t upload images.', array( 'status' => 403 ) );
		}
		$host  = strtolower( (string) wp_parse_url( $url, PHP_URL_HOST ) );
		$hosts = Settings::media_hosts();
		if ( ! in_array( $host, $hosts, true ) ) {
			return new \WP_Error( 'forbidden', 'Images are only taken from LeadMaker’s storage. Reconnect the site if this keeps happening.', array( 'status' => 403 ) );
		}

		$existing = self::attachment_by_source( $key );
		if ( $existing ) {
			if ( '' !== $alt ) {
				update_post_meta( $existing, '_wp_attachment_image_alt', wp_slash( $alt ) );
			}
			return self::attachment_answer( $existing, false );
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';

		// download_url() refuses private and local addresses (wp_safe_remote_get).
		$tmp = download_url( $url, 60 );
		if ( is_wp_error( $tmp ) ) {
			return new \WP_Error( 'unreachable', 'The image couldn’t be downloaded from LeadMaker.', array( 'status' => 502 ) );
		}
		$size = (int) filesize( $tmp );
		if ( $size <= 0 || $size > self::MAX_IMAGE ) {
			wp_delete_file( $tmp );
			return self::invalid( 'The image is empty or over 10 MB.' );
		}

		$name  = isset( $args['filename'] ) ? sanitize_file_name( (string) $args['filename'] ) : '';
		$name  = '' !== $name ? $name : 'leadmaker-image';
		$check = wp_check_filetype_and_ext( $tmp, $name, self::MIMES );
		$type  = $check['type'] ? $check['type'] : '';
		if ( ! in_array( $type, self::MIMES, true ) || false === @getimagesize( $tmp ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- an unreadable file is the answer here.
			wp_delete_file( $tmp );
			return self::invalid( 'Only JPG, PNG, GIF, WebP and AVIF images are accepted.' );
		}
		if ( $check['proper_filename'] ) {
			$name = $check['proper_filename'];
		}

		$title = isset( $args['title'] ) ? sanitize_text_field( (string) $args['title'] ) : '';
		$id    = media_handle_sideload(
			array(
				'name'     => $name,
				'tmp_name' => $tmp,
			),
			0,
			'' !== $title ? $title : null
		);
		if ( is_wp_error( $id ) ) {
			wp_delete_file( $tmp );
			return new \WP_Error( 'internal', 'WordPress couldn’t add the image to the media library.', array( 'status' => 500 ) );
		}
		update_post_meta( $id, self::SOURCE_META, $key );
		if ( '' !== $alt ) {
			update_post_meta( $id, '_wp_attachment_image_alt', wp_slash( $alt ) );
		}
		return self::attachment_answer( (int) $id, true );
	}

	/**
	 * Post.publish (no id) and post.update (with id): create or update LeadMaker's post.
	 *
	 * Creating is idempotent: a post that already carries this article's ID is updated instead
	 * of a second one being made. An update refuses a post edited in WordPress since LeadMaker
	 * last sent it (expect_modified_gmt), unless force.
	 *
	 * @param array $args See docs/plans/wp-connector/07-publishing.md.
	 * @return array|\WP_Error
	 */
	public static function publish( $args ) {
		$article = isset( $args['lmc_article_id'] ) ? strtolower( (string) $args['lmc_article_id'] ) : '';
		if ( 1 !== preg_match( '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $article ) ) {
			return self::invalid( 'The article ID is missing.' );
		}
		$title = isset( $args['title'] ) ? trim( wp_strip_all_tags( (string) $args['title'] ) ) : '';
		if ( '' === $title || mb_strlen( $title ) > 300 ) {
			return self::invalid( 'The title is empty or too long.' );
		}
		$status = isset( $args['status'] ) && 'draft' === $args['status'] ? 'draft' : 'publish';
		$cap    = 'publish' === $status ? 'publish_posts' : 'edit_posts';
		if ( ! current_user_can( $cap ) ) {
			return new \WP_Error( 'forbidden', 'The connected user can’t publish posts.', array( 'status' => 403 ) );
		}

		$post = null;
		if ( ! empty( $args['id'] ) ) {
			$post = self::own_post( $args['id'], $article );
			if ( is_wp_error( $post ) ) {
				return $post;
			}
		} else {
			$post = self::post_by_article( $article );
		}

		if ( $post && ! empty( $args['expect_modified_gmt'] ) && empty( $args['force'] ) ) {
			$expected = strtotime( (string) $args['expect_modified_gmt'] );
			$actual   = strtotime( $post->post_modified_gmt . ' UTC' );
			if ( false !== $expected && false !== $actual && abs( $actual - $expected ) > 1 ) {
				return new \WP_Error(
					'conflict',
					'The post was edited in WordPress since LeadMaker last sent it.',
					array(
						'status'  => 409,
						'details' => array( 'modified_gmt' => self::iso( $post->post_modified_gmt ) ),
					)
				);
			}
		}

		$data = array(
			'post_type'    => 'post',
			'post_title'   => $title,
			'post_content' => wp_kses_post( isset( $args['content_html'] ) ? (string) $args['content_html'] : '' ),
			'post_excerpt' => isset( $args['excerpt'] ) ? sanitize_textarea_field( (string) $args['excerpt'] ) : '',
			'post_status'  => $status,
		);
		if ( ! empty( $args['slug'] ) ) {
			$data['post_name'] = sanitize_title( (string) $args['slug'] );
		}
		if ( ! empty( $args['date_gmt'] ) ) {
			$when = strtotime( (string) $args['date_gmt'] );
			// Never a future date: LeadMaker sends scheduled posts when they are due.
			if ( false !== $when ) {
				$when                  = min( $when, time() );
				$data['post_date_gmt'] = gmdate( 'Y-m-d H:i:s', $when );
				$data['post_date']     = get_date_from_gmt( $data['post_date_gmt'] );
			}
		}
		if ( isset( $args['categories'] ) && is_array( $args['categories'] ) ) {
			$cats = array();
			foreach ( array_slice( $args['categories'], 0, 20 ) as $cat ) {
				$cat = absint( $cat );
				if ( $cat && term_exists( $cat, 'category' ) ) {
					$cats[] = $cat;
				}
			}
			if ( $cats ) {
				$data['post_category'] = $cats;
			}
		}

		$created = null === $post;
		if ( $created ) {
			$data['post_author'] = get_current_user_id();
			$id                  = wp_insert_post( wp_slash( $data ), true );
		} else {
			$data['ID'] = $post->ID;
			$id         = wp_update_post( wp_slash( $data ), true );
		}
		if ( is_wp_error( $id ) || ! $id ) {
			return new \WP_Error( 'internal', 'WordPress didn’t save the post.', array( 'status' => 500 ) );
		}
		$id = (int) $id;
		update_post_meta( $id, self::ARTICLE_META, $article );

		if ( isset( $args['tags'] ) && is_array( $args['tags'] ) ) {
			$tags = array();
			foreach ( array_slice( $args['tags'], 0, 20 ) as $tag ) {
				$tag = sanitize_text_field( (string) $tag );
				if ( '' !== $tag && mb_strlen( $tag ) <= 50 ) {
					$tags[] = $tag;
				}
			}
			wp_set_post_tags( $id, $tags, false );
		}

		if ( array_key_exists( 'featured_attachment_id', $args ) ) {
			$image = absint( $args['featured_attachment_id'] );
			if ( $image && wp_attachment_is_image( $image ) ) {
				set_post_thumbnail( $id, $image );
			} elseif ( ! $image ) {
				delete_post_thumbnail( $id );
			}
		}

		$seo = self::set_seo( $id, isset( $args['seo'] ) && is_array( $args['seo'] ) ? $args['seo'] : array() );

		clean_post_cache( $id );
		$fresh  = get_post( $id );
		$purged = Cache::purge_post( $id );
		Log::add(
			'leadmaker',
			$created ? 'post.publish' : 'post.update',
			sprintf(
				/* translators: %s: post title. */
				$created ? __( 'Published “%s”', 'leadmaker-connector' ) : __( 'Updated “%s”', 'leadmaker-connector' ),
				$title
			),
			'post',
			$id
		);

		$url = get_permalink( $id );
		return array(
			'id'           => $id,
			'created'      => $created,
			'status'       => $fresh ? $fresh->post_status : $status,
			'url'          => $url ? $url : null,
			'modified_gmt' => $fresh ? self::iso( $fresh->post_modified_gmt ) : null,
			'seo'          => $seo,
			'purged'       => $purged,
		);
	}

	/**
	 * Post.unpublish: LeadMaker's post back to a draft.
	 *
	 * @param array $args id, lmc_article_id.
	 * @return array|\WP_Error
	 */
	public static function unpublish( $args ) {
		$post = self::own_post( isset( $args['id'] ) ? $args['id'] : 0, isset( $args['lmc_article_id'] ) ? (string) $args['lmc_article_id'] : '' );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		if ( ! current_user_can( 'edit_post', $post->ID ) ) {
			return new \WP_Error( 'forbidden', 'The connected user can’t edit this post.', array( 'status' => 403 ) );
		}
		if ( 'draft' !== $post->post_status ) {
			$id = wp_update_post(
				array(
					'ID'          => $post->ID,
					'post_status' => 'draft',
				),
				true
			);
			if ( is_wp_error( $id ) ) {
				return new \WP_Error( 'internal', 'WordPress didn’t save the post.', array( 'status' => 500 ) );
			}
		}
		Cache::purge_post( $post->ID );
		/* translators: %s: post title. */
		Log::add( 'leadmaker', 'post.unpublish', sprintf( __( 'Moved “%s” back to a draft', 'leadmaker-connector' ), wp_strip_all_tags( $post->post_title ) ), 'post', $post->ID );
		$fresh = get_post( $post->ID );
		return array(
			'id'           => (int) $post->ID,
			'status'       => 'draft',
			'modified_gmt' => $fresh ? self::iso( $fresh->post_modified_gmt ) : null,
		);
	}

	/**
	 * Post.delete: LeadMaker's post to the trash (it can be restored in WordPress).
	 *
	 * @param array $args id, lmc_article_id.
	 * @return array|\WP_Error
	 */
	public static function trash( $args ) {
		$post = self::own_post( isset( $args['id'] ) ? $args['id'] : 0, isset( $args['lmc_article_id'] ) ? (string) $args['lmc_article_id'] : '' );
		if ( is_wp_error( $post ) ) {
			// Already gone: nothing to do.
			return 'not_found' === $post->get_error_code() ? array( 'trashed' => false ) : $post;
		}
		if ( ! current_user_can( 'delete_post', $post->ID ) ) {
			return new \WP_Error( 'forbidden', 'The connected user can’t delete this post.', array( 'status' => 403 ) );
		}
		if ( 'trash' !== $post->post_status && ! wp_trash_post( $post->ID ) ) {
			return new \WP_Error( 'internal', 'WordPress didn’t move the post to the trash.', array( 'status' => 500 ) );
		}
		Cache::purge_post( $post->ID );
		/* translators: %s: post title. */
		Log::add( 'leadmaker', 'post.delete', sprintf( __( 'Moved “%s” to the trash', 'leadmaker-connector' ), wp_strip_all_tags( $post->post_title ) ), 'post', $post->ID );
		return array( 'trashed' => true );
	}

	/**
	 * The SEO fields through the site's SEO plugin. Fields the plugin doesn't have are left out
	 * (an article always has a title and description; not every plugin has a focus keyword).
	 *
	 * @param int   $id  Post ID.
	 * @param array $seo title, description, focus_keyword.
	 * @return array{changed:string[],skipped:string[]}
	 */
	private static function set_seo( $id, $seo ) {
		$adapter  = Seo_Ops::adapter();
		$supports = $adapter->supports();
		$fields   = array();
		$skipped  = array();
		foreach ( array( 'title', 'description', 'focus_keyword' ) as $field ) {
			if ( ! array_key_exists( $field, $seo ) || ( ! is_string( $seo[ $field ] ) && null !== $seo[ $field ] ) ) {
				continue;
			}
			if ( in_array( $field, $supports, true ) ) {
				$fields[ $field ] = $seo[ $field ];
			} elseif ( '' !== (string) $seo[ $field ] ) {
				$skipped[] = $field;
			}
		}
		if ( ! $fields ) {
			return array(
				'changed' => array(),
				'skipped' => $skipped,
			);
		}
		$clean = Seo_Ops::clean( $fields, $supports );
		if ( is_wp_error( $clean ) ) {
			return array(
				'changed' => array(),
				'skipped' => array_keys( $fields ),
			);
		}
		$result = $adapter->set( $id, $clean );
		return array(
			'changed' => is_wp_error( $result ) ? array() : array_keys( $clean ),
			'skipped' => is_wp_error( $result ) ? array_keys( $clean ) : $skipped,
		);
	}

	/**
	 * A post LeadMaker created for this article (any status but auto-draft), or null.
	 *
	 * @param string $article Article ID.
	 * @return \WP_Post|null
	 */
	private static function post_by_article( $article ) {
		$found = get_posts(
			array(
				'post_type'      => 'post',
				'post_status'    => array( 'publish', 'draft', 'pending', 'private', 'future', 'trash' ),
				'meta_key'       => self::ARTICLE_META, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- one indexed meta key.
				'meta_value'     => $article, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value
				'posts_per_page' => 1,
				'orderby'        => 'ID',
				'order'          => 'ASC',
				'no_found_rows'  => true,
			)
		);
		if ( ! $found ) {
			return null;
		}
		$post = $found[0];
		// A copy in the trash comes back rather than a second post being made.
		if ( 'trash' === $post->post_status ) {
			wp_untrash_post( $post->ID );
			$post = get_post( $post->ID );
		}
		return $post;
	}

	/**
	 * The post with this ID, when it's a post LeadMaker created for this article.
	 *
	 * @param mixed  $id      Post ID.
	 * @param string $article Article ID ('' skips the article check).
	 * @return \WP_Post|\WP_Error
	 */
	private static function own_post( $id, $article ) {
		$post = get_post( absint( $id ) );
		if ( ! $post || 'post' !== $post->post_type ) {
			return new \WP_Error( 'not_found', 'The post is gone from the site.', array( 'status' => 404 ) );
		}
		$owner = (string) get_post_meta( $post->ID, self::ARTICLE_META, true );
		if ( '' === $owner || ( '' !== $article && ! hash_equals( $owner, strtolower( $article ) ) ) ) {
			return new \WP_Error( 'forbidden', 'LeadMaker only changes posts it published.', array( 'status' => 403 ) );
		}
		return $post;
	}

	/**
	 * The attachment imported from this source, or 0.
	 *
	 * @param string $key Source key.
	 * @return int
	 */
	private static function attachment_by_source( $key ) {
		$found = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_status'    => 'inherit',
				'meta_key'       => self::SOURCE_META, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- one indexed meta key.
				'meta_value'     => $key, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'no_found_rows'  => true,
			)
		);
		return $found ? (int) $found[0] : 0;
	}

	/**
	 * What media.sideload answers.
	 *
	 * @param int  $id      Attachment ID.
	 * @param bool $created Whether it was imported now.
	 * @return array
	 */
	private static function attachment_answer( $id, $created ) {
		$url = wp_get_attachment_url( $id );
		return array(
			'attachment_id' => $id,
			'url'           => $url ? $url : null,
			'created'       => $created,
		);
	}

	/**
	 * MySQL GMT datetime → ISO 8601, or null.
	 *
	 * @param string $gmt Datetime.
	 * @return string|null
	 */
	private static function iso( $gmt ) {
		if ( ! $gmt || 0 === strpos( $gmt, '0000-00-00' ) ) {
			return null;
		}
		return str_replace( ' ', 'T', $gmt ) . 'Z';
	}

	/**
	 * A 400 error.
	 *
	 * @param string $message Message.
	 * @return \WP_Error
	 */
	private static function invalid( $message ) {
		return new \WP_Error( 'invalid', $message, array( 'status' => 400 ) );
	}
}
