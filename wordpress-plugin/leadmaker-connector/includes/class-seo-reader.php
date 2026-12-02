<?php
/**
 * Reads the SEO fields each SEO plugin stores for a post (the adapters in includes/seo write
 * them). Values are what the site owner typed: they may still contain the plugin's template
 * variables (%%title%%, %title%…), flagged as "template".
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Per-plugin SEO field reader.
 */
final class Seo_Reader {

	/**
	 * Post meta keys per SEO plugin (AIOSEO keeps its own table instead). 'none' is our own
	 * storage for sites without an SEO plugin (printed by Native_Seo).
	 */
	const META = array(
		'yoast'    => array(
			'title'       => '_yoast_wpseo_title',
			'description' => '_yoast_wpseo_metadesc',
			'focus'       => '_yoast_wpseo_focuskw',
			'canonical'   => '_yoast_wpseo_canonical',
			'noindex'     => '_yoast_wpseo_meta-robots-noindex',
			'nofollow'    => '_yoast_wpseo_meta-robots-nofollow',
		),
		'rankmath' => array(
			'title'       => 'rank_math_title',
			'description' => 'rank_math_description',
			'focus'       => 'rank_math_focus_keyword',
			'canonical'   => 'rank_math_canonical_url',
			'robots'      => 'rank_math_robots',
		),
		'seopress' => array(
			'title'       => '_seopress_titles_title',
			'description' => '_seopress_titles_desc',
			'focus'       => '_seopress_analysis_target_kw',
			'canonical'   => '_seopress_robots_canonical',
			'noindex'     => '_seopress_robots_index',
			'nofollow'    => '_seopress_robots_follow',
		),
		'tsf'      => array(
			'title'       => '_genesis_title',
			'description' => '_genesis_description',
			'canonical'   => '_genesis_canonical_uri',
			'noindex'     => '_genesis_noindex',
			'nofollow'    => '_genesis_nofollow',
		),
		'none'     => array(
			'title'       => '_lmc_seo_title',
			'description' => '_lmc_seo_description',
			'canonical'   => '_lmc_canonical',
			'noindex'     => '_lmc_noindex',
		),
	);

	/**
	 * Whether the SEO plugin has a focus keyword field.
	 *
	 * @param string $plugin Slug.
	 * @return bool
	 */
	public static function supports_focus( $plugin ) {
		return in_array( $plugin, array( 'yoast', 'rankmath', 'seopress', 'aioseo' ), true );
	}

	/**
	 * SEO fields for several posts, keyed by post ID.
	 *
	 * @param int[]       $post_ids Post IDs (their meta should already be cached by WP_Query).
	 * @param string|null $plugin   SEO plugin slug; detected when null.
	 * @return array<int,array>
	 */
	public static function read_many( $post_ids, $plugin = null ) {
		$plugin = null === $plugin ? Environment::seo_plugin()['slug'] : $plugin;
		$out    = array();
		if ( 'aioseo' === $plugin ) {
			$rows = self::aioseo_rows( $post_ids );
			foreach ( $post_ids as $id ) {
				$out[ $id ] = self::from_aioseo( isset( $rows[ $id ] ) ? $rows[ $id ] : null );
			}
			return $out;
		}
		foreach ( $post_ids as $id ) {
			$out[ $id ] = self::read( (int) $id, $plugin );
		}
		return $out;
	}

	/**
	 * SEO fields for one post from post meta.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $plugin  SEO plugin slug.
	 * @return array{title:?string,description:?string,focus_keyword:?string,canonical:?string,noindex:bool,nofollow:bool,template:bool}
	 */
	public static function read( $post_id, $plugin ) {
		if ( 'aioseo' === $plugin ) {
			return self::read_many( array( $post_id ), 'aioseo' )[ $post_id ];
		}
		if ( ! isset( self::META[ $plugin ] ) ) {
			return self::empty_fields();
		}
		$keys = self::META[ $plugin ];
		$meta = static function ( $key ) use ( $post_id ) {
			$value = get_post_meta( $post_id, $key, true );
			return is_scalar( $value ) ? trim( (string) $value ) : '';
		};

		$noindex  = false;
		$nofollow = false;
		if ( 'rankmath' === $plugin ) {
			$robots   = get_post_meta( $post_id, $keys['robots'], true );
			$robots   = is_array( $robots ) ? $robots : array();
			$noindex  = in_array( 'noindex', $robots, true );
			$nofollow = in_array( 'nofollow', $robots, true );
		} elseif ( 'seopress' === $plugin ) {
			$noindex  = 'yes' === $meta( $keys['noindex'] );
			$nofollow = 'yes' === $meta( $keys['nofollow'] );
		} else {
			$noindex  = '1' === $meta( $keys['noindex'] );
			$nofollow = isset( $keys['nofollow'] ) && '1' === $meta( $keys['nofollow'] );
		}

		$focus = isset( $keys['focus'] ) ? $meta( $keys['focus'] ) : '';
		if ( 'rankmath' === $plugin || 'seopress' === $plugin ) {
			// A comma-separated list; the first one is the main keyword.
			$focus = trim( (string) strtok( $focus, ',' ) );
		}

		return self::fields( $meta( $keys['title'] ), $meta( $keys['description'] ), $focus, $meta( $keys['canonical'] ), $noindex, $nofollow );
	}

	/**
	 * AIOSEO rows for the posts, keyed by post ID (its own table, read-only).
	 *
	 * @param int[] $post_ids Post IDs.
	 * @return array<int,object>
	 */
	private static function aioseo_rows( $post_ids ) {
		global $wpdb;
		$ids = array_values( array_filter( array_map( 'absint', $post_ids ) ) );
		if ( empty( $ids ) ) {
			return array();
		}
		$table = $wpdb->prefix . 'aioseo_posts';
		// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- All in One SEO's own table, read-only; the IN list is built from absint() IDs.
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) ) !== $table ) {
			return array();
		}
		$placeholders = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
		$rows         = $wpdb->get_results(
			$wpdb->prepare( "SELECT post_id, title, description, keyphrases, canonical_url, robots_default, robots_noindex, robots_nofollow FROM {$wpdb->prefix}aioseo_posts WHERE post_id IN ($placeholders)", $ids )
		);
		// phpcs:enable
		$out = array();
		foreach ( (array) $rows as $row ) {
			$out[ (int) $row->post_id ] = $row;
		}
		return $out;
	}

	/**
	 * Fields from an AIOSEO row.
	 *
	 * @param object|null $row Row or null.
	 * @return array
	 */
	private static function from_aioseo( $row ) {
		if ( ! $row ) {
			return self::empty_fields();
		}
		$focus      = '';
		$keyphrases = json_decode( (string) $row->keyphrases, true );
		if ( is_array( $keyphrases ) && isset( $keyphrases['focus']['keyphrase'] ) && is_string( $keyphrases['focus']['keyphrase'] ) ) {
			$focus = $keyphrases['focus']['keyphrase'];
		}
		// With robots_default on, the post uses the site-wide defaults (indexed).
		$custom = ! (int) $row->robots_default;
		return self::fields(
			trim( (string) $row->title ),
			trim( (string) $row->description ),
			trim( $focus ),
			trim( (string) $row->canonical_url ),
			$custom && (int) $row->robots_noindex,
			$custom && (int) $row->robots_nofollow
		);
	}

	/**
	 * The shape every reader returns.
	 *
	 * @param string $title       SEO title.
	 * @param string $description Meta description.
	 * @param string $focus       Focus keyword.
	 * @param string $canonical   Canonical URL.
	 * @param bool   $noindex     Noindex.
	 * @param bool   $nofollow    Nofollow.
	 * @return array
	 */
	private static function fields( $title, $description, $focus, $canonical, $noindex, $nofollow ) {
		$or_null = static function ( $value, $max ) {
			$value = wp_strip_all_tags( (string) $value );
			return '' === $value ? null : mb_substr( $value, 0, $max );
		};
		return array(
			'title'         => $or_null( $title, 600 ),
			'description'   => $or_null( $description, 1000 ),
			'focus_keyword' => $or_null( $focus, 200 ),
			'canonical'     => '' === $canonical ? null : esc_url_raw( $canonical ),
			'noindex'       => (bool) $noindex,
			'nofollow'      => (bool) $nofollow,
			'template'      => self::is_template( $title ) || self::is_template( $description ),
		);
	}

	/**
	 * Nothing set.
	 *
	 * @return array
	 */
	private static function empty_fields() {
		return self::fields( '', '', '', '', false, false );
	}

	/**
	 * Whether a value uses the SEO plugin's template variables (%%title%%, %title%, #title, {title}).
	 *
	 * @param string $value Value.
	 * @return bool
	 */
	public static function is_template( $value ) {
		return 1 === preg_match( '/%%[a-z0-9_]+%%|%[a-z0-9_]+%|(^|\s)#(?:[a-z_]+)|\{\{?[a-z0-9_]+\}?\}/i', (string) $value );
	}
}
