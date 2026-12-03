<?php
/**
 * Update test, run inside WordPress Playground by bin/test-update.mjs.
 *
 * Installs the current build, then plays LeadMaker's update server (every outgoing request is
 * answered here): no update, an update that isn't genuine (changed file, wrong signature, wrong
 * key, an old release offered as new, a server that is down) and finally a genuine one, which
 * WordPress's own upgrader installs. The release is signed with a throwaway key made by the
 * runner; the site accepts it only because this test runs as a "local" site.
 *
 * Prints one line "LMC_RESULT {json}" for the runner.
 *
 * @package LeadMaker\Connector
 */

// phpcs:disable -- test harness, not shipped.

define( 'WP_ADMIN', true );
$_SERVER['REQUEST_URI'] = '/wp-admin/update-core.php';

$lmc_results = array();
$lmc_notices = array();

set_error_handler(
	static function ( $no, $str, $file, $line ) use ( &$lmc_notices ) {
		if ( false !== strpos( str_replace( '\\', '/', $file ), '/plugins/leadmaker-connector/' ) ) {
			$lmc_notices[] = "[$no] $str at " . basename( $file ) . ":$line";
		}
		return true;
	}
);

register_shutdown_function(
	static function () use ( &$lmc_results, &$lmc_notices ) {
		$fatal = error_get_last();
		if ( $fatal && in_array( $fatal['type'], array( E_ERROR, E_PARSE, E_COMPILE_ERROR, E_CORE_ERROR ), true ) ) {
			$lmc_results[] = array( 'fatal error', false, $fatal['message'] . ' at ' . $fatal['file'] . ':' . $fatal['line'] );
		}
		$failed = array_values( array_filter( $lmc_results, static function ( $r ) { return ! $r[1]; } ) );
		echo "\nLMC_RESULT " . json_encode(
			array(
				'wp'      => isset( $GLOBALS['wp_version'] ) ? $GLOBALS['wp_version'] : '?',
				'php'     => PHP_VERSION,
				'sodium'  => extension_loaded( 'sodium' ) ? 'extension' : 'sodium_compat',
				'passed'  => count( $lmc_results ) - count( $failed ),
				'failed'  => $failed,
				'notices' => $lmc_notices,
			)
		) . "\n";
	}
);

function lmc_check( $name, $ok, $detail = '' ) {
	$GLOBALS['lmc_results'][] = array( $name, (bool) $ok, $ok ? '' : ( is_string( $detail ) ? $detail : json_encode( $detail ) ) );
}

require '/wordpress/wp-load.php';
error_reporting( E_ALL );
require_once ABSPATH . 'wp-admin/includes/admin.php';
require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
require_once ABSPATH . 'wp-admin/includes/plugin-install.php';

use LeadMaker\Connector\Log;
use LeadMaker\Connector\Updater;

$plugin   = 'leadmaker-connector/leadmaker-connector.php';
$fixtures = json_decode( (string) file_get_contents( LMC_UPDATE_DIR . '/manifest.json' ), true );
$next     = $fixtures['version'];
$base     = 'https://shockwave.leadmaker.agency';

// LeadMaker's side, played by this test.
$GLOBALS['lmc_server'] = array(
	'down'     => false,
	'release'  => null,
	'zip'      => LMC_UPDATE_DIR . '/next.zip',
	'requests' => array(),
);
add_filter(
	'pre_http_request',
	static function ( $pre, $args, $url ) use ( $base ) {
		$ok = static function ( $body ) {
			return array(
				'headers'  => array(),
				'body'     => $body,
				'response' => array( 'code' => 200, 'message' => 'OK' ),
				'cookies'  => array(),
				'filename' => null,
			);
		};
		// WordPress.org's own update check: nothing to report.
		if ( false !== strpos( $url, 'api.wordpress.org' ) ) {
			return $ok( '{"plugins":[],"translations":[],"no_update":[]}' );
		}
		if ( 0 !== strpos( $url, $base . '/' ) ) {
			return new WP_Error( 'blocked', 'No network in this test: ' . $url );
		}
		$server                           = &$GLOBALS['lmc_server'];
		$path                             = (string) wp_parse_url( $url, PHP_URL_PATH );
		$server['requests'][]             = array( 'path' => $path, 'url' => $url, 'args' => $args );
		if ( $server['down'] ) {
			return new WP_Error( 'http_request_failed', 'cURL error 28: timed out' );
		}
		if ( '/api/wp/plugin/info' === $path ) {
			return $ok( wp_json_encode( array( 'ok' => true, 'release' => $server['release'] ) ) );
		}
		if ( '/api/wp/plugin/download' === $path ) {
			file_put_contents( $args['filename'], (string) file_get_contents( $server['zip'] ) );
			return $ok( '' );
		}
		return $ok( '{"ok":true}' );
	},
	10,
	3
);
function lmc_requests( $path ) {
	return array_values(
		array_filter(
			$GLOBALS['lmc_server']['requests'],
			static function ( $r ) use ( $path ) {
				return $r['path'] === $path;
			}
		)
	);
}
function lmc_offer( $overrides = array() ) {
	global $fixtures;
	$GLOBALS['lmc_server']['release'] = array_merge(
		array(
			'version'      => $fixtures['version'],
			'sha384'       => $fixtures['sha384'],
			'signature'    => $fixtures['signature'],
			'requires'     => '6.0',
			'requires_php' => '7.4',
			'tested'       => '7.1',
			'changelog'    => "* Faster sync.\n* <script>alert(1)</script> is shown as text.",
			'released_at'  => '2026-12-03T10:00:00Z',
		),
		$overrides
	);
	delete_site_transient( Updater::TRANSIENT );
}
function lmc_installed_version() {
	global $plugin;
	wp_clean_plugins_cache( false );
	return get_plugin_data( WP_PLUGIN_DIR . '/' . $plugin, false, false )['Version'];
}
function lmc_upgrade() {
	global $plugin;
	delete_site_transient( 'update_plugins' );
	wp_update_plugins();
	$skin     = new WP_Ajax_Upgrader_Skin();
	$upgrader = new Plugin_Upgrader( $skin );
	$result   = $upgrader->upgrade( $plugin );
	return array(
		'result' => $result,
		'errors' => $skin->get_errors()->get_error_codes(),
		'text'   => implode( ' | ', $skin->get_error_messages() ? (array) $skin->get_error_messages() : array() ),
	);
}

wp_set_current_user( 1 );
define( 'FS_METHOD', 'direct' );
WP_Filesystem();

// 1. Install and activate the current build.
$skin     = new WP_Ajax_Upgrader_Skin();
$upgrader = new Plugin_Upgrader( $skin );
lmc_check( 'installs from the zip', true === $upgrader->install( LMC_TEST_ZIP ), $skin->get_error_messages() );
lmc_check( 'activates', null === activate_plugin( $plugin ) );
$current = lmc_installed_version();
lmc_check( 'this site trusts the built-in key and the test key', 'local' === wp_get_environment_type() && in_array( $fixtures['public_key'], Updater::public_keys(), true ) && count( Updater::public_keys() ) === count( LeadMaker\Connector\PUBLIC_KEYS ) + 1, Updater::public_keys() );

// Connected, so refusals are reported to LeadMaker.
update_option( 'lmc_connection', array( 'connection_id' => '11111111-2222-3333-4444-555555555555', 'client_name' => 'Acme', 'connected_at' => time(), 'user_id' => 1, 'api_base' => $base ), false );
update_option( 'lmc_secret', str_repeat( 'ab', 32 ), false );

// 2. Nothing newer: no update shown.
wp_update_plugins();
$updates = get_site_transient( 'update_plugins' );
$asked   = lmc_requests( '/api/wp/plugin/info' );
lmc_check( 'asks LeadMaker during WordPress\'s update check', 1 === count( $asked ) && false !== strpos( $asked[0]['url'], 'version=' . $current ) && false !== strpos( $asked[0]['url'], 'channel=stable' ), $asked );
lmc_check( 'the update check doesn\'t carry the site\'s address', false === strpos( wp_json_encode( $asked[0]['args'] ) . $asked[0]['url'], wp_parse_url( home_url(), PHP_URL_HOST ) ), $asked[0] );
lmc_check( 'no release: no update offered', ! isset( $updates->response[ $plugin ] ) );
Updater::release();
Updater::release();
lmc_check( 'the answer is reused (no request on every page load)', 1 === count( lmc_requests( '/api/wp/plugin/info' ) ) );

// 3. A newer release is shown on the Updates screen.
lmc_offer();
delete_site_transient( 'update_plugins' );
wp_update_plugins();
$updates = get_site_transient( 'update_plugins' );
$offer   = isset( $updates->response[ $plugin ] ) ? $updates->response[ $plugin ] : null;
lmc_check( 'a newer release is offered with our download address', $offer && $next === $offer->new_version && $base . '/api/wp/plugin/download?version=' . $next === $offer->package && 'leadmaker-connector' === $offer->slug, $offer );
$info = plugins_api( 'plugin_information', array( 'slug' => 'leadmaker-connector' ) );
lmc_check( '"View details" shows the version and an escaped changelog', is_object( $info ) && $next === $info->version && false !== strpos( $info->sections['changelog'], 'Faster sync' ) && false === strpos( $info->sections['changelog'], '<script>' ), $info );
lmc_offer( array( 'version' => $current ) );
delete_site_transient( 'update_plugins' );
wp_update_plugins();
lmc_check( 'the same version is not an update', ! isset( get_site_transient( 'update_plugins' )->response[ $plugin ] ) );
lmc_offer( array( 'signature' => 'not-hex' ) );
lmc_check( 'a malformed answer is ignored', null === Updater::release() );

// 4. The signature check itself.
$zip = LMC_UPDATE_DIR . '/next.zip';
lmc_check( 'a genuine file verifies', true === Updater::verify_file( $zip, $next, $fixtures['sha384'], $fixtures['signature'] ) );
$r = Updater::verify_file( LMC_UPDATE_DIR . '/tampered.zip', $next, $fixtures['sha384'], $fixtures['signature'] );
lmc_check( 'a changed file is refused', is_wp_error( $r ) && 'lmc_bad_hash' === $r->get_error_code() );
$r = Updater::verify_file( LMC_UPDATE_DIR . '/tampered.zip', $next, $fixtures['tampered_sha384'], $fixtures['signature'] );
lmc_check( 'a changed file with its own hash is refused', is_wp_error( $r ) && 'lmc_bad_signature' === $r->get_error_code() );
$r = Updater::verify_file( $zip, $next, $fixtures['sha384'], $fixtures['other_key_signature'] );
lmc_check( 'a signature by another key is refused', is_wp_error( $r ) && 'lmc_bad_signature' === $r->get_error_code() );
$r = Updater::verify_file( $zip, $fixtures['older_version'], $fixtures['sha384'], $fixtures['signature'] );
lmc_check( 'the signature covers the version', is_wp_error( $r ) && 'lmc_bad_signature' === $r->get_error_code() );
$r = Updater::verify_file( $zip, $next, $fixtures['sha384'], $fixtures['signature'], array() );
lmc_check( 'with no trusted key, nothing verifies', is_wp_error( $r ) );
$r = Updater::verify_file( $zip, $next, $fixtures['sha384'], str_repeat( '0', 128 ) );
lmc_check( 'an all-zero signature is refused', is_wp_error( $r ) );
$r = Updater::verify_file( LMC_UPDATE_DIR . '/missing.zip', $next, $fixtures['sha384'], $fixtures['signature'] );
lmc_check( 'a missing file is refused', is_wp_error( $r ) );

// 5. Updates that must not install. The installed version stays.
$log_before = count( Log::recent( 200 ) );

lmc_offer();
$GLOBALS['lmc_server']['zip'] = LMC_UPDATE_DIR . '/tampered.zip';
$r                            = lmc_upgrade();
$event                        = lmc_requests( '/api/wp/events' );
$event                        = $event ? json_decode( (string) end( $event )['args']['body'], true ) : null;
lmc_check( 'a changed package is refused by WordPress\'s upgrader', true !== $r['result'] && in_array( 'lmc_bad_signature', $r['errors'], true ) && $current === lmc_installed_version(), $r );
lmc_check( 'the refusal is logged and reported to LeadMaker', count( Log::recent( 200 ) ) === $log_before + 1 && 'update.refused' === Log::recent( 1 )[0]['op'] && $event && 'update_signature_failed' === $event['event'] && $next === $event['data']['version'], array( Log::recent( 1 ), $event ) );
lmc_check( 'the refused file isn\'t left on the server', ! file_exists( WP_PLUGIN_DIR . '/leadmaker-connector/evil.php' ) && array() === glob( get_temp_dir() . 'leadmaker-connector-*' ), glob( get_temp_dir() . 'leadmaker-connector-*' ) );

lmc_offer( array( 'sha384' => $fixtures['tampered_sha384'] ) );
$r = lmc_upgrade();
lmc_check( 'a changed package with a matching hash is refused (the signature decides)', true !== $r['result'] && in_array( 'lmc_bad_signature', $r['errors'], true ) && $current === lmc_installed_version(), $r );

$GLOBALS['lmc_server']['zip'] = LMC_UPDATE_DIR . '/next.zip';
lmc_offer( array( 'signature' => $fixtures['other_key_signature'] ) );
$r = lmc_upgrade();
lmc_check( 'a release signed by someone else is refused', true !== $r['result'] && in_array( 'lmc_bad_signature', $r['errors'], true ) && $current === lmc_installed_version(), $r );

// An old genuine release served under a new version number.
lmc_offer( array( 'version' => '9.9.10', 'signature' => $fixtures['signature'] ) );
$r = lmc_upgrade();
lmc_check( 'an old release offered as a newer version is refused', true !== $r['result'] && in_array( 'lmc_bad_signature', $r['errors'], true ) && $current === lmc_installed_version(), $r );

// The offer changes to "nothing newer" between the Updates screen and the click.
lmc_offer();
delete_site_transient( 'update_plugins' );
wp_update_plugins();
lmc_offer( array( 'version' => $current ) );
$skin     = new WP_Ajax_Upgrader_Skin();
$upgrader = new Plugin_Upgrader( $skin );
$result   = $upgrader->upgrade( $plugin );
lmc_check( 'nothing is installed when LeadMaker no longer offers a newer version', true !== $result && in_array( 'lmc_update_unavailable', $skin->get_errors()->get_error_codes(), true ) && $current === lmc_installed_version(), $skin->get_error_messages() );

// LeadMaker is down.
lmc_offer();
delete_site_transient( 'update_plugins' );
wp_update_plugins();
$GLOBALS['lmc_server']['down'] = true;
$skin                          = new WP_Ajax_Upgrader_Skin();
$upgrader                      = new Plugin_Upgrader( $skin );
$result                        = $upgrader->upgrade( $plugin );
lmc_check( 'LeadMaker unreachable: a clear error, nothing changed', true !== $result && in_array( 'lmc_update_unavailable', $skin->get_errors()->get_error_codes(), true ) && $current === lmc_installed_version(), $skin->get_error_messages() );
delete_site_transient( Updater::TRANSIENT );
delete_site_transient( 'update_plugins' );
$count = count( lmc_requests( '/api/wp/plugin/info' ) );
wp_update_plugins();
Updater::release();
Updater::release();
lmc_check( 'LeadMaker unreachable: the update check stays quiet and waits before asking again', ! isset( get_site_transient( 'update_plugins' )->response[ $plugin ] ) && count( lmc_requests( '/api/wp/plugin/info' ) ) === $count + 1 );
$GLOBALS['lmc_server']['down'] = false;

// Other plugins' downloads are left alone.
lmc_check( 'other plugins\' downloads pass through', false === apply_filters( 'upgrader_pre_download', false, 'https://downloads.wordpress.org/plugin/akismet.zip', $upgrader, array( 'plugin' => 'akismet/akismet.php' ) ) );
$r = apply_filters( 'upgrader_pre_download', false, 'https://evil.example/leadmaker-connector.zip', $upgrader, array( 'plugin' => $plugin ) );
lmc_check( 'our plugin is never installed from another address unchecked', is_wp_error( $r ) || ( is_string( $r ) && true === Updater::verify_file( $r, $next, $fixtures['sha384'], $fixtures['signature'] ) ), $r );
if ( is_string( $r ) ) {
	wp_delete_file( $r );
}

// 6. The genuine release installs through WordPress's own upgrader.
lmc_offer();
$r = lmc_upgrade();
lmc_check( 'a genuine signed release installs', true === $r['result'] && array() === $r['errors'] && $next === lmc_installed_version(), $r );
lmc_check( 'the plugin is still in place and nothing extra was installed', file_exists( WP_PLUGIN_DIR . '/' . $plugin ) && ! file_exists( WP_PLUGIN_DIR . '/leadmaker-connector/evil.php' ) );
lmc_check( 'the stored answer is dropped after an update', false === get_site_transient( Updater::TRANSIENT ) );

// 7. The first request after an update tells LeadMaker the new version.
update_option( 'lmc_version', '0.9.0' );
$events = count( lmc_requests( '/api/wp/events' ) );
( new Updater() )->after_update();
$sent = lmc_requests( '/api/wp/events' );
$sent = json_decode( (string) end( $sent )['args']['body'], true );
lmc_check( 'after an update: logged, and LeadMaker is told once', LeadMaker\Connector\VERSION === get_option( 'lmc_version' ) && count( lmc_requests( '/api/wp/events' ) ) === $events + 1 && 'updated' === $sent['event'] && 'update' === Log::recent( 1 )[0]['op'], array( $sent, Log::recent( 1 ) ) );
( new Updater() )->after_update();
lmc_check( 'after an update: not told again', count( lmc_requests( '/api/wp/events' ) ) === $events + 1 );

lmc_check( 'no PHP notices from the plugin', empty( $lmc_notices ), $lmc_notices );
