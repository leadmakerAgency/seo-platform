<?php
/**
 * The site.info operation: versions, theme, plugins, SEO plugin, health flags.
 * Plugin names and versions only: no license keys, settings or user data.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Facts about the whole site.
 */
final class Site_Ops {

	/**
	 * Plugin folders that are page caches.
	 */
	const CACHE_PLUGINS = array( 'litespeed-cache', 'wp-rocket', 'w3-total-cache', 'wp-super-cache', 'sg-cachepress', 'wp-fastest-cache', 'breeze', 'hummingbird-performance', 'nitropack', 'wp-optimize', 'cache-enabler', 'comet-cache', 'swift-performance-lite', 'autoptimize' );

	/**
	 * Plugin folders that are security plugins or firewalls (they can block our requests).
	 */
	const SECURITY_PLUGINS = array( 'wordfence', 'better-wp-security', 'ithemes-security-pro', 'all-in-one-wp-security-and-firewall', 'sucuri-scanner', 'wp-cerber', 'wp-simple-firewall', 'defender-security', 'ninjafirewall', 'disable-json-api', 'disable-wp-rest-api', 'malcare-security', 'bulletproof-security' );

	/**
	 * Names of the SEO plugins.
	 */
	const SEO_NAMES = array(
		'yoast'    => 'Yoast SEO',
		'rankmath' => 'Rank Math',
		'aioseo'   => 'All in One SEO',
		'seopress' => 'SEOPress',
		'tsf'      => 'The SEO Framework',
		'none'     => '',
		'other'    => '',
	);

	/**
	 * The site.info answer.
	 *
	 * @return array
	 */
	public static function info() {
		$seo     = Environment::seo_plugin();
		$theme   = wp_get_theme();
		$parent  = $theme->parent();
		$plugins = self::plugins();
		$active  = array_keys( array_filter( wp_list_pluck( $plugins, 'active', 'slug' ) ) );

		$types  = self::content_types();
		$counts = array();
		foreach ( $types as $type ) {
			$count           = wp_count_posts( $type );
			$counts[ $type ] = isset( $count->publish ) ? (int) $count->publish : 0;
		}

		$front = 'page' === get_option( 'show_on_front' ) ? (int) get_option( 'page_on_front' ) : 0;

		return array(
			'home_url'          => home_url(),
			'site_url'          => site_url(),
			'name'              => wp_strip_all_tags( (string) get_bloginfo( 'name' ) ),
			'language'          => get_locale(),
			'timezone'          => wp_timezone_string(),
			'wp_version'        => get_bloginfo( 'version' ),
			'php_version'       => PHP_VERSION,
			'plugin_version'    => VERSION,
			'multisite'         => is_multisite(),
			'https'             => 0 === strpos( home_url(), 'https://' ),
			'permalinks_pretty' => '' !== (string) get_option( 'permalink_structure' ),
			// "Discourage search engines from indexing this site" is on when this is false.
			'blog_public'       => '0' !== (string) get_option( 'blog_public' ),
			'theme'             => array(
				'name'    => $theme->get( 'Name' ),
				'version' => $theme->get( 'Version' ),
				'parent'  => $parent ? $parent->get( 'Name' ) : null,
			),
			'seo_plugin'        => array(
				'slug'           => $seo['slug'],
				'name'           => isset( $seo['name'] ) ? $seo['name'] : self::SEO_NAMES[ $seo['slug'] ],
				'version'        => $seo['version'],
				'supports_focus' => Seo_Reader::supports_focus( $seo['slug'] ),
				'supports'       => Seo_Ops::adapter( $seo['slug'] )->supports(),
				'others'         => Environment::other_seo_plugins(),
				'native_output'  => 'none' === $seo['slug'] ? Native_Seo::active() : null,
			),
			'page_builder'      => Environment::page_builder(),
			'cache_plugins'     => array_values( array_intersect( self::CACHE_PLUGINS, $active ) ),
			'security_plugins'  => array_values( array_intersect( self::SECURITY_PLUGINS, $active ) ),
			'plugins'           => array_values( $plugins ),
			'post_types'        => $types,
			'counts'            => $counts,
			'sitemaps'          => self::sitemaps( $seo['slug'] ),
			'front_page'        => $front ? array(
				'id'   => $front,
				'type' => 'page',
			) : null,
			'posts_page'        => (int) get_option( 'page_for_posts' ) ? (int) get_option( 'page_for_posts' ) : null,
			'scopes'            => Environment::enabled_scopes(),
		);
	}

	/**
	 * Public content types LeadMaker may list (no attachments).
	 *
	 * @return string[]
	 */
	public static function content_types() {
		$types = get_post_types( array( 'public' => true ), 'names' );
		unset( $types['attachment'] );
		return array_values( $types );
	}

	/**
	 * Installed plugins: slug, name, version, active. At most 200.
	 *
	 * @return array<string,array{slug:string,name:string,version:string,active:bool}>
	 */
	private static function plugins() {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		$out = array();
		foreach ( array_slice( get_plugins(), 0, 200, true ) as $file => $data ) {
			$slug         = false !== strpos( $file, '/' ) ? dirname( $file ) : basename( $file, '.php' );
			$out[ $slug ] = array(
				'slug'    => $slug,
				'name'    => wp_strip_all_tags( (string) $data['Name'] ),
				'version' => (string) $data['Version'],
				'active'  => is_plugin_active( $file ) || ( is_multisite() && is_plugin_active_for_network( $file ) ),
			);
		}
		return $out;
	}

	/**
	 * Where the sitemaps are.
	 *
	 * @param string $seo SEO plugin slug.
	 * @return array{core:bool,seo_plugin:?string}
	 */
	private static function sitemaps( $seo ) {
		$paths = array(
			'yoast'    => '/sitemap_index.xml',
			'rankmath' => '/sitemap_index.xml',
			'aioseo'   => '/sitemap.xml',
			'seopress' => '/sitemaps.xml',
			'tsf'      => '/sitemap.xml',
		);
		$core  = function_exists( 'wp_sitemaps_get_server' ) && wp_sitemaps_get_server()->sitemaps_enabled();
		return array(
			'core'       => (bool) $core,
			'seo_plugin' => isset( $paths[ $seo ] ) ? home_url( $paths[ $seo ] ) : null,
		);
	}
}
