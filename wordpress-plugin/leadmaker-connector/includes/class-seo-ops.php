<?php
/**
 * The seo.get and seo.update operations: one post's SEO title, meta description, focus keyword,
 * canonical and noindex, through the adapter for the site's SEO plugin.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Reads and edits SEO fields.
 */
final class Seo_Ops {

	/**
	 * Every field LeadMaker edits.
	 */
	const FIELDS = array( 'title', 'description', 'focus_keyword', 'canonical', 'noindex' );

	/**
	 * Longest accepted text values (the same caps Seo_Reader reads with).
	 */
	const MAX = array(
		'title'         => 600,
		'description'   => 1000,
		'focus_keyword' => 200,
		'canonical'     => 1000,
	);

	/**
	 * Adapter classes per SEO plugin.
	 */
	const ADAPTERS = array(
		'yoast'    => SEO\Yoast::class,
		'rankmath' => SEO\Rank_Math::class,
		'aioseo'   => SEO\Aioseo::class,
		'seopress' => SEO\Seopress::class,
		'tsf'      => SEO\Tsf::class,
		'none'     => SEO\Native::class,
		'other'    => SEO\Unsupported::class,
	);

	/**
	 * The adapter for the active SEO plugin (the first one found, see Environment::seo_plugin()).
	 *
	 * @param string|null $slug Force a plugin (tests).
	 * @return SEO\Adapter
	 */
	public static function adapter( $slug = null ) {
		$slug  = null === $slug ? Environment::seo_plugin()['slug'] : $slug;
		$class = isset( self::ADAPTERS[ $slug ] ) ? self::ADAPTERS[ $slug ] : self::ADAPTERS['none'];
		return new $class();
	}

	/**
	 * Seo.get: a post's fields and what this SEO plugin supports.
	 *
	 * @param array $args id.
	 * @return array|\WP_Error
	 */
	public static function get_item( $args ) {
		$post = self::post( $args, 'read_post' );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$adapter = self::adapter();
		return array(
			'id'         => (int) $post->ID,
			'seo_plugin' => $adapter->slug(),
			'supports'   => $adapter->supports(),
			'fields'     => $adapter->get( $post->ID ),
		);
	}

	/**
	 * Seo.update: write some fields of one post.
	 *
	 * With `expect` (the values LeadMaker last saw), nothing is written when the site has
	 * different values now: someone edited them in WordPress meanwhile. The answer is a
	 * `conflict` error carrying the current values.
	 *
	 * @param array $args id, fields {title?, description?, focus_keyword?, canonical?, noindex?}, expect?.
	 * @return array|\WP_Error
	 */
	public static function update( $args ) {
		$post = self::post( $args, 'edit_post' );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$adapter = self::adapter();
		if ( ! $adapter->supports() ) {
			return new \WP_Error( 'unsupported', 'LeadMaker can’t edit the SEO plugin on this site. It works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework.', array( 'status' => 422 ) );
		}
		$fields = self::clean( isset( $args['fields'] ) ? $args['fields'] : null, $adapter->supports() );
		if ( is_wp_error( $fields ) ) {
			return $fields;
		}

		$before = $adapter->get( $post->ID );
		if ( isset( $args['expect'] ) && is_array( $args['expect'] ) ) {
			$stale = self::differs( $args['expect'], $before, $adapter->supports() );
			if ( $stale ) {
				return new \WP_Error(
					'conflict',
					'The SEO fields were changed on the site since LeadMaker last read them.',
					array(
						'status'  => 409,
						'details' => array(
							'fields'  => $stale,
							'current' => $before,
						),
					)
				);
			}
		}

		$changed = array();
		foreach ( $fields as $field => $value ) {
			if ( self::value( $before, $field ) !== $value ) {
				$changed[ $field ] = $value;
			}
		}
		if ( $changed ) {
			$result = $adapter->set( $post->ID, $changed );
			if ( is_wp_error( $result ) ) {
				return $result;
			}
		}
		$after  = $adapter->get( $post->ID );
		$purged = $changed ? Cache::purge_post( $post->ID ) : array();

		if ( $changed ) {
			Log::add(
				'leadmaker',
				'seo.update',
				sprintf(
					/* translators: 1: field names, 2: post title. */
					__( 'Changed %1$s of “%2$s”', 'leadmaker-connector' ),
					implode( ', ', array_map( array( self::class, 'label' ), array_keys( $changed ) ) ),
					wp_strip_all_tags( get_the_title( $post ) )
				),
				'post',
				$post->ID,
				array_intersect_key( $before, $changed ),
				array_intersect_key( $after, $changed )
			);
		}

		$url = get_permalink( $post );
		return array(
			'id'         => (int) $post->ID,
			'seo_plugin' => $adapter->slug(),
			'changed'    => array_keys( $changed ),
			'before'     => $before,
			'after'      => $after,
			'url'        => $url ? $url : null,
			'purged'     => $purged,
		);
	}

	/**
	 * The post, if LeadMaker's user may read or edit it.
	 *
	 * @param array  $args Op arguments (id).
	 * @param string $cap  read_post or edit_post.
	 * @return \WP_Post|\WP_Error
	 */
	private static function post( $args, $cap ) {
		$id   = isset( $args['id'] ) ? absint( $args['id'] ) : 0;
		$post = $id ? get_post( $id ) : null;
		$ok   = array_diff( Content_Ops::STATUSES, array( 'trash' ) );
		if ( ! $post || ! in_array( $post->post_type, Site_Ops::content_types(), true ) || ! in_array( $post->post_status, $ok, true ) ) {
			return new \WP_Error( 'not_found', 'No such page or post.', array( 'status' => 404 ) );
		}
		if ( ! current_user_can( $cap, $post->ID ) ) {
			return new \WP_Error( 'forbidden', 'The connected user can’t edit this.', array( 'status' => 403 ) );
		}
		return $post;
	}

	/**
	 * Check and normalise the requested fields.
	 *
	 * @param mixed    $fields   Requested fields.
	 * @param string[] $supports Fields the SEO plugin has.
	 * @return array|\WP_Error
	 */
	public static function clean( $fields, $supports ) {
		if ( ! is_array( $fields ) || empty( $fields ) ) {
			return self::invalid( 'No fields to change.' );
		}
		$out = array();
		foreach ( $fields as $field => $value ) {
			$field = (string) $field;
			if ( ! in_array( $field, self::FIELDS, true ) ) {
				return self::invalid( sprintf( 'Unknown field %s.', sanitize_key( $field ) ) );
			}
			if ( ! in_array( $field, $supports, true ) ) {
				return new \WP_Error( 'unsupported', sprintf( 'The SEO plugin on this site has no %s field.', $field ), array( 'status' => 422 ) );
			}
			if ( 'noindex' === $field ) {
				if ( ! is_bool( $value ) && 0 !== $value && 1 !== $value ) {
					return self::invalid( 'noindex must be true or false.' );
				}
				$out['noindex'] = (bool) $value;
				continue;
			}
			if ( null !== $value && ! is_string( $value ) ) {
				return self::invalid( sprintf( '%s must be text.', $field ) );
			}
			$text = self::text( (string) $value );
			if ( mb_strlen( $text ) > self::MAX[ $field ] ) {
				return self::invalid( sprintf( '%1$s is longer than %2$d characters.', $field, self::MAX[ $field ] ) );
			}
			if ( 'canonical' === $field && '' !== $text ) {
				$text = self::canonical( $text );
				if ( null === $text ) {
					return self::invalid( 'The canonical must be an http(s) address on this site.' );
				}
			}
			$out[ $field ] = $text;
		}
		return $out;
	}

	/**
	 * Plain text on one line. Not sanitize_text_field(): it would strip "%de" and the like from
	 * the SEO plugins' template variables (%description%, %%date%%).
	 *
	 * @param string $value Raw value.
	 * @return string
	 */
	public static function text( $value ) {
		$value = wp_strip_all_tags( wp_check_invalid_utf8( $value ) );
		$value = (string) preg_replace( '/[\x00-\x1F\x7F]+/u', ' ', $value );
		return trim( (string) preg_replace( '/\s+/u', ' ', $value ) );
	}

	/**
	 * A canonical address on this site (www or not), or null.
	 *
	 * @param string $url Address.
	 * @return string|null
	 */
	private static function canonical( $url ) {
		$clean = esc_url_raw( $url, array( 'http', 'https' ) );
		$host  = strtolower( (string) wp_parse_url( $clean, PHP_URL_HOST ) );
		$home  = strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
		$bare  = static function ( $h ) {
			return 0 === strpos( $h, 'www.' ) ? substr( $h, 4 ) : $h;
		};
		if ( '' === $clean || '' === $host || $bare( $host ) !== $bare( $home ) ) {
			return null;
		}
		return $clean;
	}

	/**
	 * A field's current value in the shape clean() returns ('' for unset text).
	 *
	 * @param array  $fields Normalised fields from an adapter.
	 * @param string $field  Field.
	 * @return string|bool
	 */
	private static function value( $fields, $field ) {
		if ( 'noindex' === $field ) {
			return ! empty( $fields['noindex'] );
		}
		return isset( $fields[ $field ] ) ? (string) $fields[ $field ] : '';
	}

	/**
	 * The fields whose current value isn't what LeadMaker expected.
	 *
	 * @param array    $expect   Field => value LeadMaker last saw.
	 * @param array    $current  Current fields.
	 * @param string[] $supports Fields this SEO plugin has.
	 * @return string[]
	 */
	private static function differs( $expect, $current, $supports ) {
		$stale = array();
		foreach ( $expect as $field => $value ) {
			$field = (string) $field;
			if ( ! in_array( $field, $supports, true ) ) {
				continue;
			}
			if ( 'noindex' === $field ) {
				$same = ! empty( $value ) === self::value( $current, 'noindex' );
			} else {
				$same = self::text( is_scalar( $value ) ? (string) $value : '' ) === self::text( (string) self::value( $current, $field ) );
			}
			if ( ! $same ) {
				$stale[] = $field;
			}
		}
		return $stale;
	}

	/**
	 * A field's name for the activity log.
	 *
	 * @param string $field Field.
	 * @return string
	 */
	public static function label( $field ) {
		$labels = array(
			'title'         => __( 'SEO title', 'leadmaker-connector' ),
			'description'   => __( 'meta description', 'leadmaker-connector' ),
			'focus_keyword' => __( 'focus keyword', 'leadmaker-connector' ),
			'canonical'     => __( 'canonical', 'leadmaker-connector' ),
			'noindex'       => __( 'noindex', 'leadmaker-connector' ),
		);
		return isset( $labels[ $field ] ) ? $labels[ $field ] : $field;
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
