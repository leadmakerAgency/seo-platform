<?php
/**
 * End-to-end smoke test, run inside WordPress Playground by bin/test.mjs:
 *
 *   wp-playground php --php=X --wp=Y --mount-dir <wordpress-plugin> /lmc \
 *     --define LMC_TEST_ZIP /lmc/dist/leadmaker-connector-1.0.0.zip -- /lmc/tests/smoke.php
 *
 * Installs the built zip the way "Upload Plugin" does, activates it, exercises
 * the settings, log and admin page, then deactivates and uninstalls it. Any PHP
 * notice, warning or deprecation raised from the plugin's own files fails the run.
 * Prints one line "LMC_RESULT {json}" for the runner.
 *
 * @package LeadMaker\Connector
 */

// phpcs:disable -- test harness, not shipped.

define( 'WP_ADMIN', true ); // is_admin() is true, so the admin screen loads like in wp-admin.
$_SERVER['REQUEST_URI'] = '/wp-admin/admin.php?page=leadmaker-connector';

$lmc_results = array();
$lmc_notices = array();
$lmc_other   = 0;

set_error_handler(
	static function ( $no, $str, $file, $line ) use ( &$lmc_notices, &$lmc_other ) {
		if ( false !== strpos( str_replace( '\\', '/', $file ), '/plugins/leadmaker-connector/' ) ) {
			$lmc_notices[] = "[$no] $str at " . basename( $file ) . ":$line";
		} else {
			$lmc_other++;
		}
		return true;
	}
);

register_shutdown_function(
	static function () use ( &$lmc_results, &$lmc_notices, &$lmc_other ) {
		$fatal = error_get_last();
		if ( $fatal && in_array( $fatal['type'], array( E_ERROR, E_PARSE, E_COMPILE_ERROR, E_CORE_ERROR ), true ) ) {
			$lmc_results[] = array( 'fatal error', false, $fatal['message'] . ' at ' . $fatal['file'] . ':' . $fatal['line'] );
		}
		$failed = array_values( array_filter( $lmc_results, static function ( $r ) { return ! $r[1]; } ) );
		echo "\nLMC_RESULT " . json_encode(
			array(
				'wp'      => isset( $GLOBALS['wp_version'] ) ? $GLOBALS['wp_version'] : '?',
				'php'     => PHP_VERSION,
				'passed'  => count( $lmc_results ) - count( $failed ),
				'failed'  => $failed,
				'notices' => $lmc_notices,
				'other'   => $lmc_other,
			)
		) . "\n";
	}
);

function lmc_check( $name, $ok, $detail = '' ) {
	$GLOBALS['lmc_results'][] = array( $name, (bool) $ok, $ok ? '' : ( is_string( $detail ) ? $detail : json_encode( $detail ) ) );
}

class LMC_Test_Exit extends Exception {}

require '/wordpress/wp-load.php';
error_reporting( E_ALL );
require_once ABSPATH . 'wp-admin/includes/admin.php';
require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

$plugin = 'leadmaker-connector/leadmaker-connector.php';

// Turn wp_die() and redirects into exceptions so handlers can be tested.
add_filter(
	'wp_die_handler',
	static function () {
		return static function ( $message ) {
			throw new LMC_Test_Exit( 'die: ' . ( is_wp_error( $message ) ? $message->get_error_message() : wp_strip_all_tags( (string) $message ) ) );
		};
	}
);
add_filter(
	'wp_redirect',
	static function ( $location ) {
		throw new LMC_Test_Exit( 'redirect: ' . $location );
	}
);

function lmc_run( $fn ) {
	try {
		ob_start();
		$fn();
		ob_end_clean();
		return 'returned';
	} catch ( LMC_Test_Exit $e ) {
		ob_end_clean();
		return $e->getMessage();
	}
}

function lmc_table_exists( $name ) {
	global $wpdb;
	return $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->prefix . $name ) ) === $wpdb->prefix . $name;
}

// A fake LeadMaker: the plugin's outgoing requests never leave this test.
const LMC_TEST_SECRET = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
const LMC_TEST_CONN   = '11111111-2222-3333-4444-555555555555';
$GLOBALS['lmc_http'] = array();
add_filter(
	'pre_http_request',
	static function ( $pre, $args, $url ) {
		if ( 0 !== strpos( $url, 'https://shockwave.leadmaker.agency/' ) ) {
			return $pre;
		}
		$GLOBALS['lmc_http'][] = array(
			'url'     => $url,
			'headers' => isset( $args['headers'] ) ? $args['headers'] : array(),
			'body'    => isset( $args['body'] ) ? (string) $args['body'] : '',
		);
		$path = (string) wp_parse_url( $url, PHP_URL_PATH );
		$json = array( 'ok' => true );
		if ( '/api/wp/connect/preview' === $path ) {
			$json = array( 'ok' => true, 'client_name' => 'Acme Ltd', 'site' => 'example.org' );
		} elseif ( '/api/wp/connect' === $path ) {
			$sent = json_decode( (string) $args['body'], true );
			$json = 'LMC-7F3K-Q9XP' === $sent['code']
				? array( 'ok' => true, 'connection_id' => LMC_TEST_CONN, 'secret' => LMC_TEST_SECRET, 'client_name' => 'Acme Ltd' )
				: array( 'ok' => false, 'message' => 'This code was made for other.example. Make a new code for this site.' );
		}
		return array(
			'headers'  => array(),
			'body'     => json_encode( $json ),
			'response' => array( 'code' => 200, 'message' => 'OK' ),
			'cookies'  => array(),
			'filename' => null,
		);
	},
	10,
	3
);

function lmc_last_http( $path ) {
	foreach ( array_reverse( $GLOBALS['lmc_http'] ) as $r ) {
		if ( (string) wp_parse_url( $r['url'], PHP_URL_PATH ) === $path ) {
			return $r;
		}
	}
	return null;
}

$admin_id = 1;
wp_set_current_user( $admin_id );

// 1. Install from the zip, exactly like Plugins → Add New → Upload.
define( 'FS_METHOD', 'direct' );
WP_Filesystem();
$skin     = new WP_Ajax_Upgrader_Skin();
$upgrader = new Plugin_Upgrader( $skin );
$install  = $upgrader->install( LMC_TEST_ZIP );
lmc_check( 'installs from the zip', true === $install, $skin->get_error_messages() );
lmc_check( 'zip unpacks to one folder', file_exists( WP_PLUGIN_DIR . '/' . $plugin ) );

$data = get_plugin_data( WP_PLUGIN_DIR . '/' . $plugin, false, false );
lmc_check( 'header: name and version', 'LeadMaker Connector' === $data['Name'] && '' !== $data['Version'], $data );
lmc_check( 'header: requires PHP 7.4 / WP 6.0', '7.4' === $data['RequiresPHP'] && '6.0' === $data['RequiresWP'], $data );
lmc_check( 'header: Update URI', 'https://shockwave.leadmaker.agency/api/wp/plugin' === $data['UpdateURI'], $data );

// 2. Activate.
$activated = activate_plugin( $plugin );
lmc_check( 'activates with no output or error', null === $activated, is_wp_error( $activated ) ? $activated->get_error_message() : $activated );
lmc_check( 'is active', is_plugin_active( $plugin ) );
lmc_check( 'creates lmc_log table', lmc_table_exists( 'lmc_log' ) );
lmc_check( 'creates lmc_redirects table', lmc_table_exists( 'lmc_redirects' ) );
lmc_check( 'site key made', 1 === preg_match( '/^[a-f0-9]{32}$/', (string) get_option( 'lmc_site_key' ) ) );
lmc_check( 'db version stored', '1' === get_option( 'lmc_db_version' ) );
lmc_check( 'settings stored', is_array( get_option( 'lmc_settings' ) ) );

use LeadMaker\Connector\Admin;
use LeadMaker\Connector\Log;
use LeadMaker\Connector\Plugin;
use LeadMaker\Connector\Settings;
use function LeadMaker\Connector\api_base;
use function LeadMaker\Connector\is_connected;
use function LeadMaker\Connector\normalize_code;

// 3. Helpers and settings.
$codes = array(
	'lmc7f3kq9xp'      => 'LMC-7F3K-Q9XP',
	'LMC-7F3K-Q9XP'    => 'LMC-7F3K-Q9XP',
	' 7f3k q9xp '      => 'LMC-7F3K-Q9XP',
	'LMC-7F3K-Q9X'     => '',
	'LMC-7F3K-Q9XU'    => '', // U is not in Crockford base32
	'<script>'         => '',
	'LMC-7F3K-Q9XP-00' => '',
);
foreach ( $codes as $in => $want ) {
	lmc_check( "normalize code '$in'", normalize_code( $in ) === $want, normalize_code( $in ) );
}
lmc_check( 'api base is production https', 'https://shockwave.leadmaker.agency' === api_base(), api_base() );
lmc_check( 'all scopes on by default', 5 === count( array_filter( Settings::get()['scopes'] ) ) );

update_option( 'lmc_settings', 'corrupt' );
lmc_check( 'corrupt settings fall back to defaults', Settings::get() === Settings::defaults() );
update_option( 'lmc_connection', 'corrupt', false ); // as the plugin stores it (never autoloaded)
lmc_check( 'corrupt connection reads as not connected', null === Settings::connection() && ! is_connected() );
Settings::save( array( 'scopes' => array( 'seo.write' => '0', 'bogus' => true ), 'schema' => 1 ) );
$s = Settings::get();
lmc_check( 'sanitize drops unknown scopes and casts', ! isset( $s['scopes']['bogus'] ) && false === $s['scopes']['seo.write'] && true === $s['schema'], $s );
Settings::save( Settings::defaults() );

Settings::save_connection(
	array(
		'connection_id' => 'c1',
		'client_name'   => 'Acme <b>Ltd</b>',
		'connected_at'  => time(),
		'user_id'       => 1,
	),
	'c2VjcmV0'
);
global $wpdb;
$autoload = $wpdb->get_var( $wpdb->prepare( "SELECT autoload FROM {$wpdb->options} WHERE option_name = %s", 'lmc_secret' ) );
lmc_check( 'secret is not autoloaded', in_array( $autoload, array( 'no', 'off' ), true ), $autoload );
lmc_check( 'connected after saving', is_connected() && 'Acme Ltd' === Settings::connection()['client_name'], Settings::connection() );
Settings::clear_connection();
lmc_check( 'disconnected after clearing', ! is_connected() && '' === Settings::secret() );

// 4. Activity log.
for ( $i = 0; $i < 1005; $i++ ) {
	Log::add( 'leadmaker', 'seo.update', "Change $i", 'post', 7, array( 'a' => $i ), array( 'b' => $i ) );
}
$count = (int) $wpdb->get_var( 'SELECT COUNT(*) FROM ' . Log::table() );
lmc_check( 'log capped at 1000 rows', 1000 === $count, $count );
$recent = Log::recent( 3 );
lmc_check( 'log newest first, op kept', 'Change 1004' === $recent[0]['summary'] && 'seo.update' === $recent[0]['op'], $recent[0] );
Log::add( 'evil', 'x', '<script>alert(1)</script>' );
$recent = Log::recent( 1 );
lmc_check( 'log sanitises source and summary', 'admin' === $recent[0]['source'] && false === strpos( $recent[0]['summary'], '<' ), $recent[0] );

// 5. Admin screen.
$GLOBALS['menu']    = array();
$GLOBALS['submenu'] = array();
do_action( 'admin_menu' );
$hook = get_plugin_page_hookname( 'leadmaker-connector', '' );
lmc_check( 'top-level menu registered', ! empty( $GLOBALS['admin_page_hooks']['leadmaker-connector'] ) );
lmc_check( 'settings link on Plugins screen', false !== strpos( implode( '', apply_filters( 'plugin_action_links_' . $plugin, array() ) ), 'page=leadmaker-connector' ) );

do_action( 'admin_enqueue_scripts', 'index.php' );
lmc_check( 'no assets on other admin pages', ! wp_style_is( 'lmc-admin', 'enqueued' ) && ! wp_script_is( 'lmc-admin', 'enqueued' ) );
do_action( 'admin_enqueue_scripts', $hook );
lmc_check( 'assets on our page', wp_style_is( 'lmc-admin', 'enqueued' ) && wp_script_is( 'lmc-admin', 'enqueued' ), $hook );

$admin = Plugin::instance()->admin;
lmc_check( 'admin screen loaded', $admin instanceof Admin );

ob_start();
$admin->render();
$html = ob_get_clean();
lmc_check( 'page renders connect panel', false !== strpos( $html, 'Connection code' ) && false !== strpos( $html, 'name="_wpnonce"' ), substr( $html, 0, 300 ) );
lmc_check( 'page renders scopes and log', false !== strpos( $html, 'What LeadMaker can do' ) && false !== strpos( $html, 'Activity log' ) );
lmc_check( 'log output escaped', false === strpos( $html, '<script>alert' ) );

$_GET['lmc_code'] = 'lmc7f3kq9xp';
ob_start();
$admin->render();
$html = ob_get_clean();
unset( $_GET['lmc_code'] );
lmc_check( 'one-click link prefills code and shows Approve', false !== strpos( $html, 'value="LMC-7F3K-Q9XP"' ) && false !== strpos( $html, 'Approve' ) );
lmc_check( 'approve page names the client (preview)', false !== strpos( $html, 'for <strong>Acme Ltd</strong>?' ), substr( strip_tags( $html ), 0, 400 ) );

$_GET['lmc_code'] = '"><img src=x onerror=alert(1)>';
ob_start();
$admin->render();
$html = ob_get_clean();
unset( $_GET['lmc_code'] );
lmc_check( 'hostile code in URL is dropped', false === strpos( $html, 'onerror' ) );

// Forms: nonce and capability.
$_POST    = array( 'lmc_scopes' => array( 'content.read', 'seo.write' ) );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_save_settings' ) );
$out      = lmc_run( array( $admin, 'handle_save_settings' ) );
lmc_check( 'save settings redirects with notice', false !== strpos( $out, 'lmc_notice=saved' ), $out );
lmc_check( 'scopes saved', Settings::scope_enabled( 'seo.write' ) && ! Settings::scope_enabled( 'posts.write' ) );
lmc_check( 'scope change logged', 'settings.scopes' === Log::recent( 1 )[0]['op'] );

$_POST    = array( 'lmc_scopes' => array() );
$_REQUEST = array( '_wpnonce' => 'forged' );
$out      = lmc_run( array( $admin, 'handle_save_settings' ) );
lmc_check( 'bad nonce is refused', 0 === strpos( $out, 'die:' ) && Settings::scope_enabled( 'seo.write' ), $out );

$seen = null;
add_action(
	'leadmaker_connector_connect_requested',
	static function ( $code ) use ( &$seen ) {
		$seen = $code;
	}
);
$_POST    = array( 'lmc_code' => 'nope' );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_connect' ) );
$out      = lmc_run( array( $admin, 'handle_connect' ) );
lmc_check( 'bad code rejected', false !== strpos( $out, 'lmc_notice=bad_code' ) && null === $seen, $out );
$_POST = array( 'lmc_code' => 'LMC-AAAA-BBBB' );
$out   = lmc_run( array( $admin, 'handle_connect' ) );
lmc_check( 'refused code shows LeadMaker’s reason', false !== strpos( $out, 'lmc_notice=connect_failed' ) && ! is_connected()
	&& false !== strpos( (string) get_transient( 'lmc_error_' . $admin_id ), 'other.example' ), $out );
$_POST = array( 'lmc_code' => 'lmc 7f3k q9xp' );
$out   = lmc_run( array( $admin, 'handle_connect' ) );
lmc_check( 'good code connects', 'LMC-7F3K-Q9XP' === $seen && false !== strpos( $out, 'lmc_notice=connected' ) && is_connected(), array( $out, $seen ) );
$sent = json_decode( lmc_last_http( '/api/wp/connect' )['body'], true );
lmc_check(
	'handshake sends facts, never the email',
	'LMC-7F3K-Q9XP' === $sent['code'] && 1 === preg_match( '/^[a-f0-9]{32}$/', $sent['site_key'] ) && 'admin' === $sent['user']['login']
		&& isset( $sent['rest_url'], $sent['ajax_url'], $sent['wp_version'], $sent['seo_plugin']['slug'] )
		&& false === strpos( lmc_last_http( '/api/wp/connect' )['body'], (string) get_option( 'admin_email' ) ),
	$sent
);
lmc_check(
	'secret stored, not autoloaded',
	LMC_TEST_SECRET === Settings::secret() && LMC_TEST_CONN === Settings::connection()['connection_id'],
	array(
		'secret'  => substr( Settings::secret(), 0, 12 ),
		'raw'     => substr( (string) $wpdb->get_var( "SELECT option_value FROM {$wpdb->options} WHERE option_name = 'lmc_secret'" ), 0, 12 ),
		'conn'    => Settings::connection(),
		'mock'    => substr( (string) lmc_last_http( '/api/wp/connect' )['body'], 0, 0 ),
		'lastlog' => Log::recent( 2 ),
	)
);
lmc_check( 'connect is logged', 'connect' === Log::recent( 1 )[0]['op'] );

$sub = wp_insert_user(
	array(
		'user_login' => 'lmc_sub',
		'user_pass'  => wp_generate_password(),
		'role'       => 'subscriber',
	)
);
wp_set_current_user( $sub );
$out = lmc_run( array( $admin, 'render' ) );
lmc_check( 'non-admin cannot open the page', 0 === strpos( $out, 'die:' ) && false !== stripos( $out, 'not allowed' ), $out );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_save_settings' ) );
$out      = lmc_run( array( $admin, 'handle_save_settings' ) );
lmc_check( 'non-admin cannot save settings', 0 === strpos( $out, 'die:' ), $out );
wp_set_current_user( $admin_id );
$_POST    = array();
$_REQUEST = array();

// 6. Signed requests (vectors shared with Shockwave's src/lib/wp-connector/sign.ts).
use LeadMaker\Connector\Router;
use LeadMaker\Connector\Signature;

$vector_body = '{"op":"ping","args":{},"request_id":"r1"}';
$canonical   = Signature::canonical( 'POST', '/lmc/v1/rpc', 1767225600, '0123456789abcdef0123456789abcdef', $vector_body );
lmc_check( 'canonical string matches Shockwave', "POST\n/lmc/v1/rpc\n1767225600\n0123456789abcdef0123456789abcdef\n838b811a18ec40a79ff37c015b9bfb449eed1a893ca8e2370bf319903c42f6dc" === $canonical, $canonical );
lmc_check( 'rpc signature matches Shockwave', '9b751d8ae8a84e5f12ecbe018bb47e09868afa74519a1b94986c29f9d18459ac' === Signature::sign( LMC_TEST_SECRET, $canonical ) );
lmc_check(
	'event signature matches Shockwave',
	'c5674fed8aeaec084684cd6c0c868449b39bde2e3b87b74ffe64bb348e188f67' === Signature::sign( LMC_TEST_SECRET, Signature::canonical( 'POST', '/api/wp/events', 1767225600, 'fedcba9876543210fedcba9876543210', '{"event":"deactivated"}' ) )
);

function lmc_signed( $body, $overrides = array() ) {
	$ts    = isset( $overrides['ts'] ) ? $overrides['ts'] : time();
	$nonce = isset( $overrides['nonce'] ) ? $overrides['nonce'] : bin2hex( random_bytes( 16 ) );
	return array(
		'connection' => isset( $overrides['connection'] ) ? $overrides['connection'] : LMC_TEST_CONN,
		'timestamp'  => (string) $ts,
		'nonce'      => $nonce,
		'signature'  => Signature::sign( isset( $overrides['secret'] ) ? $overrides['secret'] : LMC_TEST_SECRET, Signature::canonical( 'POST', '/lmc/v1/rpc', $ts, $nonce, $body ) ),
	);
}

$ping    = '{"op":"ping","args":{},"request_id":"a"}';
$headers = lmc_signed( $ping );
$r       = Router::handle( $headers, $ping );
lmc_check( 'signed ping works', 200 === $r['status'] && true === $r['body']['ok'] && isset( $r['body']['data']['wp_version'], $r['body']['data']['scopes'] ) && $r['body']['plugin_version'] === LeadMaker\Connector\VERSION, $r );
$r = Router::handle( $headers, $ping );
lmc_check( 'replayed nonce refused', 401 === $r['status'] && 'bad_signature' === $r['body']['error']['code'], $r );
$r = Router::handle( lmc_signed( $ping ), str_replace( 'ping', 'pong', $ping ) );
lmc_check( 'tampered body refused', 401 === $r['status'], $r );
$r = Router::handle( lmc_signed( $ping, array( 'ts' => time() - 301 ) ), $ping );
lmc_check( 'old timestamp refused', 401 === $r['status'], $r );
$r = Router::handle( lmc_signed( $ping, array( 'secret' => str_repeat( 'f', 64 ) ) ), $ping );
lmc_check( 'wrong secret refused', 401 === $r['status'], $r );
$r = Router::handle( lmc_signed( $ping, array( 'connection' => '99999999-2222-3333-4444-555555555555' ) ), $ping );
lmc_check( 'wrong connection refused', 401 === $r['status'], $r );
$r = Router::handle( lmc_signed( $ping, array( 'nonce' => 'NOT-HEX' ) ), $ping );
lmc_check( 'malformed nonce refused', 401 === $r['status'], $r );
lmc_check( 'bad signature logged once', 1 === count( array_filter( Log::recent( 20 ), static function ( $row ) { return 'security.bad_signature' === $row['op']; } ) ) );
$unknown = '{"op":"options.update","args":{"name":"siteurl"}}';
$r       = Router::handle( lmc_signed( $unknown ), $unknown );
lmc_check( 'unknown op refused', 404 === $r['status'] && 'unknown_op' === $r['body']['error']['code'], $r );
$big = str_repeat( 'x', Signature::MAX_BODY + 1 );
$r   = Router::handle( lmc_signed( $big ), $big );
lmc_check( 'oversized body refused', 413 === $r['status'], $r['status'] );

// Through the REST API (/wp-json/lmc/v1/rpc and ?rest_route= both land here).
lmc_check( 'REST route registered', isset( rest_get_server()->get_routes()['/lmc/v1/rpc'] ) );
lmc_check( 'admin-ajax fallback registered', false !== has_action( 'wp_ajax_nopriv_lmc_rpc' ) && false !== has_action( 'wp_ajax_lmc_rpc' ) );
wp_set_current_user( 0 );
$request = new WP_REST_Request( 'POST', '/lmc/v1/rpc' );
foreach ( lmc_signed( $ping ) as $name => $value ) {
	$request->set_header( 'X-LMC-' . $name, $value );
}
$request->set_body( $ping );
$response = rest_do_request( $request );
lmc_check( 'REST transport: signed ping as a logged-out visitor', 200 === $response->get_status() && true === $response->get_data()['ok'], $response->get_data() );
$request = new WP_REST_Request( 'POST', '/lmc/v1/rpc' );
$request->set_body( $ping );
$response = rest_do_request( $request );
lmc_check( 'REST transport: unsigned refused', 401 === $response->get_status(), $response->get_status() );
lmc_check( 'request runs as the approving admin, then restores', 0 === get_current_user_id() );
wp_set_current_user( $admin_id );

// The approving user is gone: refused.
$saved = get_option( 'lmc_connection' );
update_option( 'lmc_connection', array_merge( $saved, array( 'user_id' => 999999 ) ), false );
$r = Router::handle( lmc_signed( $ping ), $ping );
lmc_check( 'deleted approver refused', 403 === $r['status'] && 'forbidden' === $r['body']['error']['code'], $r );
update_option( 'lmc_connection', $saved, false );

// Events to LeadMaker are signed.
$_POST    = array( 'lmc_scopes' => array( 'content.read', 'seo.write', 'posts.write' ) );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_save_settings' ) );
lmc_run( array( $admin, 'handle_save_settings' ) );
$event = lmc_last_http( '/api/wp/events' );
$eh    = $event ? array_change_key_case( $event['headers'], CASE_LOWER ) : array();
lmc_check(
	'scope change sends a signed event',
	$event && 'scopes_changed' === json_decode( $event['body'], true )['event']
		&& hash_equals( Signature::sign( LMC_TEST_SECRET, Signature::canonical( 'POST', '/api/wp/events', $eh['x-lmc-timestamp'], $eh['x-lmc-nonce'], $event['body'] ) ), $eh['x-lmc-signature'] ),
	$event
);

// LeadMaker asks the site to disconnect.
$bye = '{"op":"connection.disconnect","args":{}}';
$r   = Router::handle( lmc_signed( $bye ), $bye );
lmc_check( 'LeadMaker can disconnect the site', 200 === $r['status'] && ! is_connected() && 'leadmaker' === Log::recent( 1 )[0]['source'], $r );
$r = Router::handle( lmc_signed( $ping ), $ping );
lmc_check( 'after disconnect, requests are refused', 401 === $r['status'] && 'not_connected' === $r['body']['error']['code'], $r );

// The admin disconnects: LeadMaker is told, the secret is gone.
$_POST    = array( 'lmc_code' => 'LMC-7F3K-Q9XP' );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_connect' ) );
lmc_run( array( $admin, 'handle_connect' ) );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_disconnect' ) );
$count    = count( $GLOBALS['lmc_http'] );
$out      = lmc_run( array( $admin, 'handle_disconnect' ) );
$event    = lmc_last_http( '/api/wp/events' );
lmc_check( 'Disconnect button tells LeadMaker and forgets the secret', false !== strpos( $out, 'lmc_notice=disconnected' ) && ! is_connected() && '' === Settings::secret()
	&& count( $GLOBALS['lmc_http'] ) > $count && 'disconnected' === json_decode( $event['body'], true )['event'], $out );
$_REQUEST = array( '_wpnonce' => 'forged' );
lmc_check( 'Disconnect needs a nonce', 0 === strpos( lmc_run( array( $admin, 'handle_disconnect' ) ), 'die:' ) );

// Connected again for the deactivation event below.
$_POST    = array( 'lmc_code' => 'LMC-7F3K-Q9XP' );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_connect' ) );
lmc_run( array( $admin, 'handle_connect' ) );
ob_start();
$admin->render();
$html = ob_get_clean();
lmc_check( 'connected page shows client, approver and Disconnect', false !== strpos( $html, 'connected to LeadMaker for Acme Ltd' ) && false !== strpos( $html, 'approved by admin' ) && false !== strpos( $html, 'lmc_disconnect' ) );
$_POST    = array();
$_REQUEST = array();

// 7. Deactivate keeps data; uninstall removes everything.
deactivate_plugins( $plugin );
lmc_check( 'deactivated', ! is_plugin_active( $plugin ) );
$event = lmc_last_http( '/api/wp/events' );
lmc_check( 'deactivation tells LeadMaker', $event && 'deactivated' === json_decode( $event['body'], true )['event'] );
activate_plugin( $plugin );
$event = lmc_last_http( '/api/wp/events' );
lmc_check( 'reactivation tells LeadMaker (still connected)', is_connected() && $event && 'activated' === json_decode( $event['body'], true )['event'] );
deactivate_plugins( $plugin );
lmc_check( 'deactivation keeps tables and options', lmc_table_exists( 'lmc_log' ) && false !== get_option( 'lmc_site_key' ) );

set_transient( 'lmc_n_abcdef', 1, 600 );
update_option( 'lmc_secret', 'x', false );
uninstall_plugin( $plugin );
wp_cache_flush();
$left = $wpdb->get_col( "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE 'lmc%' OR option_name LIKE '%transient%lmc%'" );
lmc_check( 'uninstall removes options and transients', empty( $left ), $left );
lmc_check( 'uninstall drops tables', ! lmc_table_exists( 'lmc_log' ) && ! lmc_table_exists( 'lmc_redirects' ) );

$deleted = delete_plugins( array( $plugin ) );
lmc_check( 'plugin files delete cleanly', true === $deleted && ! file_exists( WP_PLUGIN_DIR . '/leadmaker-connector' ), is_wp_error( $deleted ) ? $deleted->get_error_message() : $deleted );

lmc_check( 'no PHP notices from the plugin', empty( $lmc_notices ), $lmc_notices );
