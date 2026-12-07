<?php
/**
 * Page cache purges after LeadMaker changes a post, so visitors and Google see the change.
 * Each cache plugin is called only when it is active.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Purges one post from WordPress's object cache and the common page caches.
 */
final class Cache {

	/**
	 * Purge a post everywhere we know how.
	 *
	 * @param int $post_id Post ID.
	 * @return string[] The caches that were purged.
	 */
	public static function purge_post( $post_id ) {
		$post_id = (int) $post_id;
		$url     = get_permalink( $post_id );
		$done    = array( 'core' );
		clean_post_cache( $post_id );

		// The hooks and functions below belong to the cache plugins, not to us.
		// phpcs:disable WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		if ( function_exists( 'rocket_clean_post' ) ) {
			rocket_clean_post( $post_id );
			$done[] = 'wp-rocket';
		}
		if ( has_action( 'litespeed_purge_post' ) ) {
			do_action( 'litespeed_purge_post', $post_id );
			$done[] = 'litespeed';
		}
		if ( function_exists( 'w3tc_flush_post' ) ) {
			w3tc_flush_post( $post_id );
			$done[] = 'w3-total-cache';
		}
		if ( function_exists( 'wp_cache_post_change' ) ) {
			wp_cache_post_change( $post_id );
			$done[] = 'wp-super-cache';
		}
		if ( $url && function_exists( 'sg_cachepress_purge_cache' ) ) {
			sg_cachepress_purge_cache( $url );
			$done[] = 'siteground';
		}
		if ( function_exists( 'wpfc_clear_post_cache_by_id' ) ) {
			wpfc_clear_post_cache_by_id( $post_id );
			$done[] = 'wp-fastest-cache';
		}
		if ( $url && has_action( 'cloudflare_purge_by_url' ) ) {
			do_action( 'cloudflare_purge_by_url', array( $url ) );
			$done[] = 'cloudflare';
		}
		// phpcs:enable

		/**
		 * After LeadMaker purged a post, for hosts with their own page cache.
		 *
		 * @param int          $post_id Post ID.
		 * @param string|false $url     Its address.
		 */
		do_action( 'leadmaker_connector_purged_post', $post_id, $url );
		return $done;
	}

	/**
	 * Purge the whole page cache (after a change that shows on every page, like the schema).
	 *
	 * @return string[] The caches that were purged.
	 */
	public static function purge_all() {
		$done = array();
		// The hooks and functions below belong to the cache plugins, not to us.
		// phpcs:disable WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		if ( function_exists( 'rocket_clean_domain' ) ) {
			rocket_clean_domain();
			$done[] = 'wp-rocket';
		}
		if ( has_action( 'litespeed_purge_all' ) ) {
			do_action( 'litespeed_purge_all' );
			$done[] = 'litespeed';
		}
		if ( function_exists( 'w3tc_flush_all' ) ) {
			w3tc_flush_all();
			$done[] = 'w3-total-cache';
		}
		if ( function_exists( 'wp_cache_clear_cache' ) ) {
			wp_cache_clear_cache();
			$done[] = 'wp-super-cache';
		}
		if ( function_exists( 'sg_cachepress_purge_everything' ) ) {
			sg_cachepress_purge_everything();
			$done[] = 'siteground';
		}
		if ( function_exists( 'wpfc_clear_all_cache' ) ) {
			wpfc_clear_all_cache();
			$done[] = 'wp-fastest-cache';
		}
		// phpcs:enable

		/**
		 * After LeadMaker purged the whole page cache, for hosts with their own page cache.
		 */
		do_action( 'leadmaker_connector_purged_all' );
		return $done;
	}
}
