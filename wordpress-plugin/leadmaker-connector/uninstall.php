<?php
/**
 * Runs only when the plugin is deleted from the Plugins screen (not on deactivation).
 * Removes every table, option and transient the plugin created.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\Uninstall;

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

/**
 * Remove the plugin's data from the current site.
 *
 * @return void
 */
function clean_site() {
	global $wpdb;

	$options = array( 'lmc_settings', 'lmc_connection', 'lmc_secret', 'lmc_site_key', 'lmc_db_version', 'lmc_version', 'lmc_schema', 'lmc_redirect_map' );
	foreach ( $options as $option ) {
		delete_option( $option );
	}

	// Transients we create are named lmc_* (replay nonces, update checks, rate limits).
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- one-off cleanup on uninstall.
	$wpdb->query(
		$wpdb->prepare(
			"DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s",
			$wpdb->esc_like( '_transient_lmc_' ) . '%',
			$wpdb->esc_like( '_transient_timeout_lmc_' ) . '%'
		)
	);

	wp_clear_scheduled_hook( 'lmc_daily' );

	// SEO fields stored for sites without an SEO plugin (printed only while the plugin is active),
	// and the markers on posts and images LeadMaker published. The posts and images stay: they
	// belong to the site.
	foreach ( array( '_lmc_seo_title', '_lmc_seo_description', '_lmc_canonical', '_lmc_noindex', '_lmc_article_id', '_lmc_source' ) as $key ) {
		delete_post_meta_by_key( $key );
	}

	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange -- removing our own tables on uninstall.
	$wpdb->query( "DROP TABLE IF EXISTS {$wpdb->prefix}lmc_log" );
	$wpdb->query( "DROP TABLE IF EXISTS {$wpdb->prefix}lmc_redirects" );
	// phpcs:enable
}

/**
 * Clean every site of a network, or the single site.
 *
 * @return void
 */
function run() {
	// The stored answer of the last update check.
	delete_site_transient( 'lmc_update_info' );
	if ( ! is_multisite() ) {
		clean_site();
		return;
	}
	$site_ids = get_sites(
		array(
			'fields' => 'ids',
			'number' => 0,
		)
	);
	foreach ( $site_ids as $site_id ) {
		switch_to_blog( (int) $site_id );
		clean_site();
		restore_current_blog();
	}
}

run();
