<?php
/**
 * The content.list and content.get operations: pages and posts with their SEO fields.
 * Read-only. Never runs content filters (the_content), so it stays cheap on big sites.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Lists and reads pages and posts.
 */
final class Content_Ops {

	const STATUSES         = array( 'publish', 'draft', 'future', 'private', 'pending', 'trash' );
	const DEFAULT_STATUS   = array( 'publish', 'draft', 'future', 'private', 'pending' );
	const DEFAULT_TYPES    = array( 'page', 'post' );
	const MAX_PER_PAGE     = 100;
	const DEFAULT_PER_PAGE = 100;

	/**
	 * Per-request facts used for every item (front page, menu items, authors).
	 *
	 * @var array|null
	 */
	private static $context = null;

	/**
	 * Content.list: the next items after a given ID, plus the total.
	 *
	 * Listed by ID with a cursor (after_id), not by page number: when a post is trashed or
	 * deleted while LeadMaker reads a long list, page numbers shift and an item is skipped.
	 * Reads the posts table directly, so the list is the same whatever other plugins do to
	 * queries (a translation plugin would otherwise hide every language but one).
	 *
	 * @param array $args types[], status[], modified_after (ISO 8601), after_id, per_page.
	 * @return array|\WP_Error
	 */
	public static function list_items( $args ) {
		global $wpdb;

		$types = self::types( isset( $args['types'] ) ? $args['types'] : null );
		if ( empty( $types ) ) {
			return new \WP_Error( 'invalid', 'No valid content types.', array( 'status' => 400 ) );
		}
		$status = isset( $args['status'] ) && is_array( $args['status'] )
			? array_values( array_intersect( self::STATUSES, array_map( 'strval', $args['status'] ) ) )
			: self::DEFAULT_STATUS;
		if ( empty( $status ) ) {
			return new \WP_Error( 'invalid', 'No valid statuses.', array( 'status' => 400 ) );
		}
		$after_id = isset( $args['after_id'] ) ? absint( $args['after_id'] ) : 0;
		$per_page = isset( $args['per_page'] ) ? max( 1, min( self::MAX_PER_PAGE, (int) $args['per_page'] ) ) : self::DEFAULT_PER_PAGE;

		$where  = 'post_type IN (' . implode( ',', array_fill( 0, count( $types ), '%s' ) ) . ') AND post_status IN (' . implode( ',', array_fill( 0, count( $status ), '%s' ) ) . ')';
		$values = array_merge( $types, $status );
		if ( ! empty( $args['modified_after'] ) ) {
			$after = strtotime( (string) $args['modified_after'] );
			if ( false === $after ) {
				return new \WP_Error( 'invalid', 'modified_after must be an ISO 8601 date.', array( 'status' => 400 ) );
			}
			// post_modified (site time), not post_modified_gmt: WordPress leaves the GMT column
			// empty on drafts that were never edited, and those must not be missed.
			$where   .= ' AND post_modified >= %s';
			$values[] = get_date_from_gmt( gmdate( 'Y-m-d H:i:s', $after ) );
		}

		// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare, WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber, PluginCheck.Security.DirectDB.UnescapedDBParameter -- read-only; $where holds only placeholders, filled by prepare().
		$total = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE {$where}", $values ) );
		// One more than asked for, to know whether there is a next request.
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT ID FROM {$wpdb->posts} WHERE {$where} AND ID > %d ORDER BY ID ASC LIMIT %d",
				array_merge( $values, array( $after_id, $per_page + 1 ) )
			)
		);
		// phpcs:enable
		$ids  = array_map( 'intval', (array) $ids );
		$more = count( $ids ) > $per_page;
		$ids  = array_slice( $ids, 0, $per_page );

		// Posts and their meta in two queries instead of two per post.
		if ( $ids && function_exists( '_prime_post_caches' ) ) {
			_prime_post_caches( $ids, false, true );
		}
		$posts = array_values( array_filter( array_map( 'get_post', $ids ) ) );
		$seo   = Seo_Reader::read_many( wp_list_pluck( $posts, 'ID' ) );
		$items = array();
		foreach ( $posts as $post ) {
			$items[] = self::item( $post, $seo[ $post->ID ] );
		}

		return array(
			'items'    => $items,
			'total'    => $total,
			'last_id'  => $ids ? (int) end( $ids ) : $after_id,
			'more'     => $more,
			'per_page' => $per_page,
		);
	}

	/**
	 * Content.get: one item with its raw content, excerpt and terms.
	 *
	 * @param array $args id.
	 * @return array|\WP_Error
	 */
	public static function get_item( $args ) {
		$id   = isset( $args['id'] ) ? absint( $args['id'] ) : 0;
		$post = $id ? get_post( $id ) : null;
		if ( ! $post || ! in_array( $post->post_type, Site_Ops::content_types(), true ) || ! in_array( $post->post_status, self::STATUSES, true ) ) {
			return new \WP_Error( 'not_found', 'No such page or post.', array( 'status' => 404 ) );
		}
		if ( ! current_user_can( 'read_post', $post->ID ) ) {
			return new \WP_Error( 'forbidden', 'The connected user can’t read this.', array( 'status' => 403 ) );
		}
		$item = self::item( $post, Seo_Reader::read_many( array( $post->ID ) )[ $post->ID ] );

		// Page-builder layouts aren't HTML we can edit; password-protected content stays private.
		$item['content_html'] = null === $item['builder'] && ! $item['password_protected'] ? (string) $post->post_content : null;
		$item['excerpt']      = $item['password_protected'] ? '' : (string) $post->post_excerpt;
		$item['categories']   = self::terms( $post->ID, 'category' );
		$item['tags']         = self::terms( $post->ID, 'post_tag' );
		return $item;
	}

	/**
	 * Allowed content types from the request (public types only).
	 *
	 * @param mixed $requested Requested types.
	 * @return string[]
	 */
	private static function types( $requested ) {
		$public = Site_Ops::content_types();
		if ( ! is_array( $requested ) || empty( $requested ) ) {
			return array_values( array_intersect( self::DEFAULT_TYPES, $public ) );
		}
		return array_values( array_intersect( $public, array_map( 'strval', $requested ) ) );
	}

	/**
	 * One item in the shape Shockwave stores.
	 *
	 * @param \WP_Post $post Post.
	 * @param array    $seo  SEO fields.
	 * @return array
	 */
	private static function item( $post, $seo ) {
		$ctx     = self::context();
		$builder = self::builder( $post );
		$author  = (int) $post->post_author;
		if ( ! array_key_exists( $author, $ctx['authors'] ) ) {
			$ctx['authors'][ $author ] = $author ? (string) get_the_author_meta( 'display_name', $author ) : null;
			self::$context             = $ctx;
		}
		$image = get_the_post_thumbnail_url( $post, 'full' );
		$url   = get_permalink( $post );

		return array(
			'id'                 => (int) $post->ID,
			'type'               => $post->post_type,
			'status'             => $post->post_status,
			'title'              => html_entity_decode( wp_strip_all_tags( $post->post_title ), ENT_QUOTES, 'UTF-8' ),
			'slug'               => $post->post_name,
			'url'                => $url ? $url : null,
			'parent'             => (int) $post->post_parent,
			'menu_order'         => (int) $post->menu_order,
			'modified_gmt'       => self::iso( self::modified_gmt( $post ) ),
			'published_gmt'      => self::iso( $post->post_date_gmt ),
			'author_name'        => $ctx['authors'][ $author ],
			'word_count'         => self::word_count( $post, $builder ),
			'builder'            => $builder,
			'featured_image_url' => $image ? $image : null,
			'template'           => get_page_template_slug( $post ) ? get_page_template_slug( $post ) : null,
			'seo'                => $seo,
			'is_front_page'      => $post->ID === $ctx['front'],
			'is_posts_page'      => $post->ID === $ctx['posts'],
			'in_menu'            => isset( $ctx['menu'][ $post->ID ] ),
			'password_protected' => '' !== (string) $post->post_password,
		);
	}

	/**
	 * Front page, posts page and the pages linked from the site's menus (computed once).
	 *
	 * @return array{front:int,posts:int,menu:array<int,bool>,authors:array<int,?string>}
	 */
	private static function context() {
		if ( null !== self::$context ) {
			return self::$context;
		}
		$menu = array();
		foreach ( array_unique( array_filter( (array) get_nav_menu_locations() ) ) as $menu_id ) {
			foreach ( (array) wp_get_nav_menu_items( $menu_id ) as $entry ) {
				if ( isset( $entry->type, $entry->object_id ) && 'post_type' === $entry->type ) {
					$menu[ (int) $entry->object_id ] = true;
				}
			}
		}
		self::$context = array(
			'front'   => 'page' === get_option( 'show_on_front' ) ? (int) get_option( 'page_on_front' ) : 0,
			'posts'   => (int) get_option( 'page_for_posts' ),
			'menu'    => $menu,
			'authors' => array(),
		);
		return self::$context;
	}

	/**
	 * Forget the per-request context (tests change menus and options between calls).
	 *
	 * @return void
	 */
	public static function reset_context() {
		self::$context = null;
	}

	/**
	 * The page builder that owns this post's layout, or null for the block/classic editor.
	 *
	 * @param \WP_Post $post Post.
	 * @return string|null
	 */
	private static function builder( $post ) {
		$id = $post->ID;
		if ( 'builder' === get_post_meta( $id, '_elementor_edit_mode', true ) ) {
			return 'elementor';
		}
		if ( 'on' === get_post_meta( $id, '_et_pb_use_builder', true ) ) {
			return 'divi';
		}
		if ( '' !== (string) get_post_meta( $id, '_bricks_page_content_2', true ) ) {
			return 'bricks';
		}
		if ( '1' === (string) get_post_meta( $id, '_fl_builder_enabled', true ) ) {
			return 'beaver';
		}
		if ( '' !== (string) get_post_meta( $id, 'ct_builder_shortcodes', true ) ) {
			return 'oxygen';
		}
		if ( false !== strpos( $post->post_content, '[vc_row' ) ) {
			return 'wpbakery';
		}
		return null;
	}

	/**
	 * Words in the post's own content (tags and shortcodes removed). Null when a page builder
	 * keeps the text elsewhere and the content is empty.
	 *
	 * @param \WP_Post    $post    Post.
	 * @param string|null $builder Page builder.
	 * @return int|null
	 */
	private static function word_count( $post, $builder ) {
		$text = wp_strip_all_tags( strip_shortcodes( (string) $post->post_content ) );
		if ( 'wpbakery' === $builder ) {
			$text = wp_strip_all_tags( preg_replace( '/\[\/?[a-z_]+[^\]]*\]/i', ' ', (string) $post->post_content ) );
		}
		$count = preg_match_all( '/[\p{L}\p{N}][\p{L}\p{N}\'’-]*/u', html_entity_decode( $text, ENT_QUOTES, 'UTF-8' ) );
		if ( ! $count && null !== $builder ) {
			return null;
		}
		return (int) $count;
	}

	/**
	 * Term names of a taxonomy for a post.
	 *
	 * @param int    $post_id  Post ID.
	 * @param string $taxonomy Taxonomy.
	 * @return string[]
	 */
	private static function terms( $post_id, $taxonomy ) {
		$terms = get_the_terms( $post_id, $taxonomy );
		return is_array( $terms ) ? array_values( wp_list_pluck( $terms, 'name' ) ) : array();
	}

	/**
	 * When the post last changed, in GMT (never-edited drafts only have the site-time column).
	 *
	 * @param \WP_Post $post Post.
	 * @return string
	 */
	private static function modified_gmt( $post ) {
		if ( $post->post_modified_gmt && 0 !== strpos( $post->post_modified_gmt, '0000-00-00' ) ) {
			return $post->post_modified_gmt;
		}
		return $post->post_modified ? get_gmt_from_date( $post->post_modified ) : '';
	}

	/**
	 * MySQL GMT datetime → ISO 8601, or null for the zero date.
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
}
