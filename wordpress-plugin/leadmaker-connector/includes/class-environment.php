<?php
/**
 * Facts about this WordPress install, sent when connecting and with every ping.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Detects versions, the SEO plugin and the page builder. Reads constants only: no queries.
 */
final class Environment {

	/**
	 * SEO plugins LeadMaker recognises but can't edit: their version constant by name. On these
	 * sites nothing is written, and our own SEO tags stay off so no tag is printed twice.
	 */
	const OTHER_SEO = array(
		'Slim SEO'     => 'SLIM_SEO_VER',
		'SmartCrawl'   => 'SMARTCRAWL_VERSION',
		'Squirrly SEO' => 'SQ_VERSION',
		'WP Meta SEO'  => 'WPMSEO_VERSION',
	);

	/**
	 * The active SEO plugin: one LeadMaker can edit, "other" (recognised but not editable, with
	 * its name) or "none".
	 *
	 * @return array{slug:string,version:string|null,name?:string}
	 */
	public static function seo_plugin() {
		$known = array(
			'yoast'    => 'WPSEO_VERSION',
			'rankmath' => 'RANK_MATH_VERSION',
			'aioseo'   => 'AIOSEO_VERSION',
			'seopress' => 'SEOPRESS_VERSION',
			'tsf'      => 'THE_SEO_FRAMEWORK_VERSION',
		);
		foreach ( $known as $slug => $constant ) {
			if ( defined( $constant ) ) {
				return array(
					'slug'    => $slug,
					'version' => substr( (string) constant( $constant ), 0, 40 ),
				);
			}
		}
		foreach ( self::OTHER_SEO as $name => $constant ) {
			if ( defined( $constant ) ) {
				return array(
					'slug'    => 'other',
					'version' => substr( (string) constant( $constant ), 0, 40 ),
					'name'    => $name,
				);
			}
		}
		return array(
			'slug'    => 'none',
			'version' => null,
		);
	}

	/**
	 * Other active SEO plugins besides the one LeadMaker uses (running two is a problem worth
	 * telling the site owner about).
	 *
	 * @return string[]
	 */
	public static function other_seo_plugins() {
		$found = array();
		foreach ( array(
			'yoast'    => 'WPSEO_VERSION',
			'rankmath' => 'RANK_MATH_VERSION',
			'aioseo'   => 'AIOSEO_VERSION',
			'seopress' => 'SEOPRESS_VERSION',
			'tsf'      => 'THE_SEO_FRAMEWORK_VERSION',
		) as $slug => $constant ) {
			if ( defined( $constant ) ) {
				$found[] = $slug;
			}
		}
		return array_slice( $found, 1 );
	}

	/**
	 * The page builder in use, if any.
	 *
	 * @return string|null
	 */
	public static function page_builder() {
		$known = array(
			'elementor' => 'ELEMENTOR_VERSION',
			'divi'      => 'ET_BUILDER_VERSION',
			'wpbakery'  => 'WPB_VC_VERSION',
			'bricks'    => 'BRICKS_VERSION',
			'beaver'    => 'FL_BUILDER_VERSION',
			'oxygen'    => 'CT_VERSION',
		);
		foreach ( $known as $slug => $constant ) {
			if ( defined( $constant ) ) {
				return $slug;
			}
		}
		$theme = wp_get_theme();
		if ( 'Divi' === $theme->get_template() ) {
			return 'divi';
		}
		return null;
	}

	/**
	 * The scopes the site owner left on.
	 *
	 * @return string[]
	 */
	public static function enabled_scopes() {
		$settings = Settings::get();
		return array_values( array_keys( array_filter( $settings['scopes'] ) ) );
	}

	/**
	 * Facts for a ping.
	 *
	 * @return array
	 */
	public static function summary() {
		return array(
			'home_url'     => home_url(),
			'wp_version'   => get_bloginfo( 'version' ),
			'php_version'  => PHP_VERSION,
			'seo_plugin'   => self::seo_plugin(),
			'page_builder' => self::page_builder(),
			'scopes'       => self::enabled_scopes(),
			'time'         => time(),
		);
	}

	/**
	 * Everything sent when connecting. The user's email is never sent.
	 *
	 * @param \WP_User $user The approving administrator.
	 * @return array
	 */
	public static function connect_facts( $user ) {
		return array(
			'site_key'          => Settings::site_key(),
			'home_url'          => untrailingslashit( home_url() ),
			'site_url'          => untrailingslashit( site_url() ),
			'rest_url'          => get_rest_url(),
			'ajax_url'          => admin_url( 'admin-ajax.php' ),
			'wp_version'        => get_bloginfo( 'version' ),
			'php_version'       => PHP_VERSION,
			'plugin_version'    => VERSION,
			'seo_plugin'        => self::seo_plugin(),
			'page_builder'      => self::page_builder(),
			'multisite'         => is_multisite(),
			'permalinks_pretty' => '' !== (string) get_option( 'permalink_structure' ),
			'scopes'            => self::enabled_scopes(),
			'user'              => array(
				'id'    => (int) $user->ID,
				'login' => (string) $user->user_login,
			),
		);
	}
}
