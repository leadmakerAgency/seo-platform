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
		// Images "in LeadMaker's storage" for media.sideload: a real PNG, or text for the bad one.
		if ( isset( $GLOBALS['lmc_image_host'] ) && 0 === strpos( $url, 'https://' . $GLOBALS['lmc_image_host'] . '/' ) ) {
			$GLOBALS['lmc_image_requests'][] = $url;
			$png = base64_decode( 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==' );
			$body = false !== strpos( $url, 'not-an-image' ) ? 'just text' : $png;
			if ( ! empty( $args['stream'] ) && ! empty( $args['filename'] ) ) {
				file_put_contents( $args['filename'], $body );
			}
			return array( 'headers' => array( 'content-type' => 'image/png' ), 'body' => $args['stream'] ? '' : $body, 'response' => array( 'code' => 200, 'message' => 'OK' ), 'cookies' => array(), 'filename' => isset( $args['filename'] ) ? $args['filename'] : null );
		}
		if ( 0 !== strpos( $url, 'https://shockwave.leadmaker.agency/' ) ) {
			return $pre;
		}
		// LeadMaker down (section 6d).
		if ( ! empty( $GLOBALS['lmc_api_down'] ) ) {
			$GLOBALS['lmc_http_down'][] = $url;
			return new WP_Error( 'http_request_failed', 'cURL error 7: Failed to connect to shockwave.leadmaker.agency' );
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
				? array( 'ok' => true, 'connection_id' => LMC_TEST_CONN, 'secret' => LMC_TEST_SECRET, 'client_name' => 'Acme Ltd', 'media_hosts' => array( 'Storage.LeadMaker-Test.com', 'bad host', 'http://x.com' ) )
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
lmc_check( 'db version stored', '2' === get_option( 'lmc_db_version' ) );
$autoload = $wpdb->get_col( "SELECT autoload FROM {$wpdb->options} WHERE option_name IN ( 'lmc_db_version', 'lmc_redirect_map', 'lmc_schema' )" );
lmc_check( 'options read on every page exist and are autoloaded (no query per page)', 3 === count( $autoload ) && ! array_diff( $autoload, array( 'yes', 'on', 'auto-on', 'auto' ) ), $autoload );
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
lmc_check( 'media hosts from the handshake stored, cleaned', array( 'storage.leadmaker-test.com' ) === Settings::media_hosts(), Settings::connection() );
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
lmc_check( 'old timestamp refused, with this server\'s time so LeadMaker can tell a wrong clock', 401 === $r['status'] && 'bad_signature' === $r['body']['error']['code'] && abs( $r['body']['error']['details']['time'] - time() ) < 5, $r );
$r = Router::handle( lmc_signed( $ping, array( 'secret' => str_repeat( 'e', 64 ) ) ), $ping );
lmc_check( 'a wrong secret gets no details', 401 === $r['status'] && ! isset( $r['body']['error']['details'] ), $r );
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

// 6b. Site info and the page inventory (phase 4).
use LeadMaker\Connector\Content_Ops;
use LeadMaker\Connector\Seo_Reader;

function lmc_op( $op, $args = array() ) {
	$body = wp_json_encode(
		array(
			'op'   => $op,
			'args' => $args,
		)
	);
	return Router::handle( lmc_signed( $body ), $body );
}

$words      = trim( str_repeat( 'Pool cleaning tips for summer. ', 70 ) ); // 350 words
$home_id    = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'Home', 'post_content' => '<p>Welcome</p>' ) );
$about_id   = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'About &amp; Team', 'post_content' => $words ) );
$builder_id = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'Landing', 'post_content' => '' ) );
$post_id    = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Summer guide', 'post_content' => "<!-- wp:paragraph --><p>$words</p><!-- /wp:paragraph -->", 'post_excerpt' => 'Short.' ) );
$draft_id   = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'draft', 'post_title' => 'Draft idea' ) );
$secret_id  = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Members', 'post_content' => 'hidden words here', 'post_password' => 'pw' ) );
$trash_id   = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Old post' ) );
wp_trash_post( $trash_id );
update_post_meta( $builder_id, '_elementor_edit_mode', 'builder' );
wp_set_post_terms( $post_id, array( 'Guides', 'Summer' ), 'post_tag' );
update_option( 'show_on_front', 'page' );
update_option( 'page_on_front', $home_id );
$menu_id = wp_create_nav_menu( 'Main ' . wp_generate_password( 4, false ) );
wp_update_nav_menu_item(
	$menu_id,
	0,
	array(
		'menu-item-object-id' => $about_id,
		'menu-item-object'    => 'page',
		'menu-item-type'      => 'post_type',
		'menu-item-status'    => 'publish',
	)
);
set_theme_mod( 'nav_menu_locations', array( 'primary' => $menu_id ) );
Content_Ops::reset_context();

$r    = lmc_op( 'site.info' );
$info = $r['body']['data'];
lmc_check(
	'site.info: versions, theme, health flags',
	200 === $r['status'] && $info['blog_public'] === true && 'none' === $info['seo_plugin']['slug'] && $home_id === $info['front_page']['id']
		&& isset( $info['theme']['name'], $info['plugins'][0]['slug'], $info['timezone'] ) && in_array( 'page', $info['post_types'], true )
		&& ! in_array( 'attachment', $info['post_types'], true ) && $info['counts']['post'] >= 2 && LeadMaker\Connector\VERSION === $info['plugin_version'],
	$info
);
lmc_check( 'site.info lists our plugin as active, nothing secret', in_array( 'leadmaker-connector', wp_list_pluck( array_filter( $info['plugins'], static function ( $p ) { return $p['active']; } ), 'slug' ), true ) && false === strpos( wp_json_encode( $info ), (string) get_option( 'admin_email' ) ) );
update_option( 'blog_public', '0' );
lmc_check( 'site.info: discourage search engines detected', false === lmc_op( 'site.info' )['body']['data']['blog_public'] );
update_option( 'blog_public', '1' );

$r     = lmc_op( 'content.list', array( 'per_page' => 2 ) );
$list  = $r['body']['data'];
$total = (int) $list['total'];
lmc_check( 'content.list: two items, the total, a cursor and "more"', 200 === $r['status'] && 2 === count( $list['items'] ) && $total >= 6 && true === $list['more'] && $list['last_id'] === $list['items'][1]['id'], $list );
$all      = array();
$cursor   = 0;
$requests = 0;
do {
	$chunk = lmc_op( 'content.list', array( 'per_page' => 2, 'after_id' => $cursor ) )['body']['data'];
	foreach ( $chunk['items'] as $item ) {
		$all[ $item['id'] ] = $item;
	}
	$cursor = $chunk['last_id'];
	++$requests;
} while ( $chunk['more'] && $requests < 50 );
$sorted = array_keys( $all );
sort( $sorted );
lmc_check( 'content.list: every item once, sorted by ID, the same total on every request', count( $all ) === $total && array_keys( $all ) === $sorted && $total === $chunk['total'] && (int) ceil( $total / 2 ) === $requests, array( count( $all ), $total, $requests ) );

// A post trashed while LeadMaker is half-way through the list: nothing after it is skipped.
$extra_ids = array();
for ( $i = 0; $i < 5; $i++ ) {
	$extra_ids[] = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'draft', 'post_title' => 'Cursor ' . $i ) );
}
$first = lmc_op( 'content.list', array( 'per_page' => 2, 'after_id' => $extra_ids[0] - 1 ) )['body']['data'];
wp_trash_post( $extra_ids[0] );
$next = lmc_op( 'content.list', array( 'per_page' => 2, 'after_id' => $first['last_id'] ) )['body']['data'];
lmc_check( 'content.list: a post trashed mid-way shifts nothing', array( $extra_ids[0], $extra_ids[1] ) === wp_list_pluck( $first['items'], 'id' ) && array( $extra_ids[2], $extra_ids[3] ) === wp_list_pluck( $next['items'], 'id' ), array( $first, $next ) );
foreach ( $extra_ids as $extra_id ) {
	wp_delete_post( $extra_id, true );
}
$end = lmc_op( 'content.list', array( 'after_id' => 999999999 ) )['body']['data'];
lmc_check( 'content.list: past the end is empty, no more', array() === $end['items'] && false === $end['more'] && 999999999 === $end['last_id'] && $total === $end['total'], $end );

// Other plugins' query filters (a translation plugin hiding other languages) don't change the list.
$hide_all = static function ( $where ) {
	return $where . ' AND 1=0';
};
add_filter( 'posts_where', $hide_all );
lmc_check( 'content.list: not affected by other plugins\' query filters', $total === lmc_op( 'content.list' )['body']['data']['total'] && $total === count( lmc_op( 'content.list' )['body']['data']['items'] ) );
remove_filter( 'posts_where', $hide_all );

// Notices or HTML printed by other plugins while an operation runs never reach the answer.
$noise = static function () {
	echo '<b>Warning</b>: something printed by another plugin';
};
add_action( 'clean_post_cache', $noise );
ob_start();
$r      = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'Noise test' ) ) );
$leaked = ob_get_clean();
remove_action( 'clean_post_cache', $noise );
lmc_check( 'stray output during an operation is dropped', 200 === $r['status'] && '' === $leaked, array( $r['status'], $leaked ) );
lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => '' ) ) );
lmc_check( 'content.list: trash excluded by default, drafts included', ! isset( $all[ $trash_id ] ) && isset( $all[ $draft_id ] ) && 'draft' === $all[ $draft_id ]['status'] );
lmc_check( 'content.list: front page and menu flags', $all[ $home_id ]['is_front_page'] && ! $all[ $home_id ]['in_menu'] && $all[ $about_id ]['in_menu'] );
lmc_check( 'content.list: titles decoded, words counted', 'About & Team' === $all[ $about_id ]['title'] && 350 === $all[ $about_id ]['word_count'] && 350 === $all[ $post_id ]['word_count'], array( $all[ $about_id ]['title'], $all[ $about_id ]['word_count'], $all[ $post_id ]['word_count'] ) );
lmc_check( 'content.list: page builder detected, no word count', 'elementor' === $all[ $builder_id ]['builder'] && null === $all[ $builder_id ]['word_count'] && null === $all[ $post_id ]['builder'] );
lmc_check( 'content.list: dates and URLs', 1 === preg_match( '/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', $all[ $post_id ]['modified_gmt'] ) && 0 === strpos( $all[ $post_id ]['url'], home_url() ) && null === $all[ $draft_id ]['published_gmt'] );
lmc_check( 'content.list: password-protected flagged', $all[ $secret_id ]['password_protected'] && ! $all[ $post_id ]['password_protected'] );
$trash = lmc_op( 'content.list', array( 'status' => array( 'trash' ) ) )['body']['data']['items'];
lmc_check( 'content.list: trash on request', 1 === count( $trash ) && $trash_id === $trash[0]['id'] && 'trash' === $trash[0]['status'] );
$future = lmc_op( 'content.list', array( 'modified_after' => gmdate( 'c', time() + 3600 ) ) );
$past   = lmc_op( 'content.list', array( 'modified_after' => '2000-01-01T00:00:00Z' ) );
lmc_check( 'content.list: modified_after (never-edited drafts included)', 0 === $future['body']['data']['total'] && $total === $past['body']['data']['total'], array( $future['body'], $past['body']['data']['total'], $total ) );
lmc_check( 'never-edited draft has a modified date', null !== $all[ $draft_id ]['modified_gmt'] );
lmc_check( 'content.list: bad date and bad types refused', 400 === lmc_op( 'content.list', array( 'modified_after' => 'soon' ) )['status'] && 400 === lmc_op( 'content.list', array( 'types' => array( 'attachment', 'nav_menu_item' ) ) )['status'] );
lmc_check( 'content.list: request size capped at 100', 100 === lmc_op( 'content.list', array( 'per_page' => 5000 ) )['body']['data']['per_page'] );

$got = lmc_op( 'content.get', array( 'id' => $post_id ) )['body']['data'];
lmc_check( 'content.get: content, excerpt and tags', false !== strpos( $got['content_html'], 'wp:paragraph' ) && 'Short.' === $got['excerpt'] && array( 'Guides', 'Summer' ) === $got['tags'], $got );
lmc_check( 'content.get: no HTML for builder pages or protected posts', null === lmc_op( 'content.get', array( 'id' => $builder_id ) )['body']['data']['content_html'] && null === lmc_op( 'content.get', array( 'id' => $secret_id ) )['body']['data']['content_html'] );
lmc_check( 'content.get: unknown id', 404 === lmc_op( 'content.get', array( 'id' => 999999 ) )['status'] && 'not_found' === lmc_op( 'content.get', array( 'id' => 999999 ) )['body']['error']['code'] );

// SEO fields from each SEO plugin's storage.
update_post_meta( $post_id, 'rank_math_title', 'Summer pool guide' );
update_post_meta( $post_id, 'rank_math_description', 'How to keep a pool clean all summer.' );
update_post_meta( $post_id, 'rank_math_focus_keyword', 'pool cleaning, summer pool' );
update_post_meta( $post_id, 'rank_math_robots', array( 'noindex', 'nofollow' ) );
$rm = Seo_Reader::read( $post_id, 'rankmath' );
lmc_check( 'Rank Math fields', 'Summer pool guide' === $rm['title'] && 'pool cleaning' === $rm['focus_keyword'] && $rm['noindex'] && $rm['nofollow'] && ! $rm['template'], $rm );
update_post_meta( $post_id, '_seopress_titles_title', '%%post_title%% | Acme' );
update_post_meta( $post_id, '_seopress_robots_index', 'yes' );
$sp = Seo_Reader::read( $post_id, 'seopress' );
lmc_check( 'SEOPress fields and template flag', $sp['noindex'] && $sp['template'], $sp );
update_post_meta( $post_id, '_genesis_noindex', '1' );
update_post_meta( $post_id, '_genesis_description', 'TSF description' );
$tsf = Seo_Reader::read( $post_id, 'tsf' );
lmc_check( 'The SEO Framework fields', $tsf['noindex'] && 'TSF description' === $tsf['description'] && null === $tsf['focus_keyword'] && ! Seo_Reader::supports_focus( 'tsf' ), $tsf );
global $wpdb;
$wpdb->query( "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}aioseo_posts (id integer primary key, post_id integer, title text, description text, keyphrases text, canonical_url text, robots_default integer, robots_noindex integer, robots_nofollow integer)" );
$wpdb->insert( $wpdb->prefix . 'aioseo_posts', array( 'post_id' => $post_id, 'title' => 'AIO title', 'description' => '', 'keyphrases' => '{"focus":{"keyphrase":"pool tips"}}', 'canonical_url' => '', 'robots_default' => 0, 'robots_noindex' => 1, 'robots_nofollow' => 0 ) );
$aio = Seo_Reader::read( $post_id, 'aioseo' );
lmc_check( 'All in One SEO fields (its own table)', 'AIO title' === $aio['title'] && 'pool tips' === $aio['focus_keyword'] && $aio['noindex'] && null === $aio['description'], $aio );
$none = Seo_Reader::read( $about_id, 'aioseo' );
lmc_check( 'All in One SEO: no row means defaults', null === $none['title'] && ! $none['noindex'] );

// 6b2. Publishing articles (phase 7). No SEO plugin here: the native fields.
// The image "storage" is this site's own host, so WordPress's safe-request check passes offline.
$GLOBALS['lmc_image_host']     = (string) wp_parse_url( home_url(), PHP_URL_HOST );
$GLOBALS['lmc_image_requests'] = array();
$saved                         = get_option( 'lmc_connection' );
$settings_before               = Settings::get();
$on                            = $settings_before;
$on['scopes']['posts.write']   = true;
Settings::save( $on );
$img                           = 'https://' . $GLOBALS['lmc_image_host'] . '/storage/v1/object/sign/content-media/a/photo.png?token=abc';

$r = lmc_op( 'terms.list', array( 'taxonomy' => 'category' ) );
lmc_check( 'terms.list: categories with the default one', 200 === $r['status'] && in_array( $r['body']['data']['default'], wp_list_pluck( $r['body']['data']['terms'], 'id' ), true ), $r );
lmc_check( 'terms.list: unknown taxonomy refused', 400 === lmc_op( 'terms.list', array( 'taxonomy' => 'nav_menu' ) )['status'] );

$r = lmc_op( 'media.sideload', array( 'url' => $img, 'source_key' => str_repeat( 'a', 40 ), 'alt' => 'A pool' ) );
lmc_check( 'media.sideload: refused from a host LeadMaker didn’t name', 403 === $r['status'] && array() === $GLOBALS['lmc_image_requests'], $r );
update_option( 'lmc_connection', array_merge( $saved, array( 'media_hosts' => array( $GLOBALS['lmc_image_host'] ) ) ), false );
$r      = lmc_op( 'media.sideload', array( 'url' => $img, 'source_key' => str_repeat( 'a', 40 ), 'filename' => 'pool.png', 'alt' => 'A clean pool', 'title' => 'Pool' ) );
$att_id = 200 === $r['status'] ? $r['body']['data']['attachment_id'] : 0;
lmc_check( 'media.sideload: the image is in the media library with its alt text', $att_id && wp_attachment_is_image( $att_id ) && 'A clean pool' === get_post_meta( $att_id, '_wp_attachment_image_alt', true ) && true === $r['body']['data']['created'], $r );
$r = lmc_op( 'media.sideload', array( 'url' => $img, 'source_key' => str_repeat( 'a', 40 ) ) );
lmc_check( 'media.sideload: the same image again is not imported twice', 200 === $r['status'] && $att_id === $r['body']['data']['attachment_id'] && false === $r['body']['data']['created'] && 1 === count( $GLOBALS['lmc_image_requests'] ), $r );
$r = lmc_op( 'media.sideload', array( 'url' => 'https://' . $GLOBALS['lmc_image_host'] . '/not-an-image.png', 'source_key' => str_repeat( 'b', 40 ) ) );
lmc_check( 'media.sideload: a file that isn’t an image is refused', 400 === $r['status'], $r );
lmc_check( 'media.sideload: http and a bad key refused', 400 === lmc_op( 'media.sideload', array( 'url' => str_replace( 'https:', 'http:', $img ), 'source_key' => str_repeat( 'c', 40 ) ) )['status'] && 400 === lmc_op( 'media.sideload', array( 'url' => $img, 'source_key' => 'x' ) )['status'] );

$cat     = wp_insert_term( 'Pool care', 'category' );
$cat_id  = is_wp_error( $cat ) ? 0 : (int) $cat['term_id'];
$article = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
$args    = array(
	'lmc_article_id'         => $article,
	'title'                  => 'How to keep your pool clean',
	'slug'                   => 'keep-your-pool-clean',
	'content_html'           => '<h2>Skim daily</h2><p>Leaves sink.</p><script>alert(1)</script><p><img src="' . esc_url( wp_get_attachment_url( $att_id ) ) . '" alt="x"></p>',
	'excerpt'                => 'Three habits.',
	'status'                 => 'publish',
	'categories'             => array( $cat_id, 999999 ),
	'tags'                   => array( 'Summer', 'Pools' ),
	'featured_attachment_id' => $att_id,
	'seo'                    => array( 'title' => 'Keep your pool clean | Acme', 'description' => 'Three daily habits that keep your pool clear all summer.', 'focus_keyword' => 'pool cleaning' ),
);
$r       = lmc_op( 'post.publish', $args );
$pub     = 200 === $r['status'] ? $r['body']['data'] : array();
$post    = $pub ? get_post( $pub['id'] ) : null;
lmc_check(
	'post.publish: a published post with its terms, featured image and SEO fields',
	$post && 'publish' === $post->post_status && 'post' === $post->post_type && 'keep-your-pool-clean' === $post->post_name
		&& array( $cat_id ) === wp_get_post_categories( $post->ID ) && array( 'Pools', 'Summer' ) === wp_get_post_tags( $post->ID, array( 'fields' => 'names', 'orderby' => 'name' ) )
		&& $att_id === (int) get_post_thumbnail_id( $post->ID ) && 'Keep your pool clean | Acme' === get_post_meta( $post->ID, '_lmc_seo_title', true )
		&& true === $pub['created'] && array( 'focus_keyword' ) === $pub['seo']['skipped'] && $article === get_post_meta( $post->ID, '_lmc_article_id', true ),
	$r
);
lmc_check( 'post.publish: scripts removed from the content', $post && false === strpos( $post->post_content, '<script' ) && false !== strpos( $post->post_content, '<h2>Skim daily</h2>' ) );
$r = lmc_op( 'post.publish', array_merge( $args, array( 'title' => 'How to keep your pool clean (2026)' ) ) );
lmc_check( 'post.publish again for the same article: the same post, updated', 200 === $r['status'] && $pub['id'] === $r['body']['data']['id'] && false === $r['body']['data']['created'] && 1 === count( get_posts( array( 'post_type' => 'post', 'meta_key' => '_lmc_article_id', 'meta_value' => $article, 'post_status' => 'any' ) ) ), $r );
$modified = $r['body']['data']['modified_gmt'];

$stale = array_merge( $args, array( 'id' => $pub['id'], 'expect_modified_gmt' => '2001-01-01T00:00:00Z' ) );
$r     = lmc_op( 'post.update', $stale );
lmc_check( 'post.update: refused when the post was edited in WordPress since (conflict)', 409 === $r['status'] && 'conflict' === $r['body']['error']['code'] && $modified === $r['body']['error']['details']['modified_gmt'], $r );
$r = lmc_op( 'post.update', array_merge( $stale, array( 'force' => true, 'excerpt' => 'Forced.' ) ) );
lmc_check( 'post.update: force overwrites', 200 === $r['status'] && 'Forced.' === get_post( $pub['id'] )->post_excerpt, $r );
$r = lmc_op( 'post.update', array_merge( $args, array( 'id' => $pub['id'], 'expect_modified_gmt' => $r['body']['data']['modified_gmt'] ) ) );
lmc_check( 'post.update: goes through when nothing changed in WordPress', 200 === $r['status'], $r );
$theirs = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'The owner’s own post' ) );
$r      = lmc_op( 'post.update', array_merge( $args, array( 'id' => $theirs ) ) );
$r2     = lmc_op( 'post.delete', array( 'id' => $theirs, 'lmc_article_id' => $article ) );
lmc_check( 'posts LeadMaker didn’t publish are never changed or deleted', 403 === $r['status'] && 403 === $r2['status'] && 'publish' === get_post_status( $theirs ), array( $r, $r2 ) );
lmc_check( 'post.update without an ID refused', 400 === lmc_op( 'post.update', $args )['status'] );

$future = lmc_op( 'post.publish', array_merge( $args, array( 'lmc_article_id' => 'aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff', 'slug' => 'later', 'date_gmt' => gmdate( 'c', time() + 86400 ) ) ) );
lmc_check( 'post.publish: never scheduled in WordPress (a future date becomes now)', 200 === $future['status'] && 'publish' === $future['body']['data']['status'], $future );
$back = lmc_op( 'post.publish', array_merge( $args, array( 'lmc_article_id' => 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001', 'slug' => 'dated', 'date_gmt' => '2026-01-15T09:30:00Z' ) ) );
lmc_check( 'post.publish: a past date is kept', 200 === $back['status'] && '2026-01-15 09:30:00' === get_post( $back['body']['data']['id'] )->post_date_gmt, $back );

$r = lmc_op( 'post.unpublish', array( 'id' => $pub['id'], 'lmc_article_id' => $article ) );
lmc_check( 'post.unpublish: back to a draft', 200 === $r['status'] && 'draft' === get_post_status( $pub['id'] ), $r );
$r = lmc_op( 'post.delete', array( 'id' => $pub['id'], 'lmc_article_id' => $article ) );
lmc_check( 'post.delete: to the trash, not deleted for good', 200 === $r['status'] && 'trash' === get_post_status( $pub['id'] ), $r );
$r = lmc_op( 'post.publish', $args );
lmc_check( 'post.publish after a delete: the post comes back from the trash, no duplicate', 200 === $r['status'] && $pub['id'] === $r['body']['data']['id'] && 'publish' === get_post_status( $pub['id'] ), $r );
lmc_check( 'post.delete of a post already gone: no error', 200 === lmc_op( 'post.delete', array( 'id' => 99999999, 'lmc_article_id' => $article ) )['status'] );

$settings                          = Settings::get();
$settings['scopes']['posts.write'] = false;
Settings::save( $settings );
$r = lmc_op( 'post.publish', $args );
lmc_check( 'publishing switched off: post.publish refused, terms.list still works', 403 === $r['status'] && 'scope_disabled' === $r['body']['error']['code'] && 200 === lmc_op( 'terms.list' )['status'] );
Settings::save( $settings_before );
update_option( 'lmc_connection', $saved, false );

// 6b3. Redirects and LocalBusiness schema (phase 8). No Redirection plugin here: our own table.
use LeadMaker\Connector\Redirects;
use LeadMaker\Connector\Schema;

$all_on           = $settings_before;
$all_on['scopes'] = array_fill_keys( Settings::SCOPES, true );
Settings::save( $all_on );
$r = lmc_op( 'redirects.list' );
lmc_check( 'redirects.list: empty, our own table', 200 === $r['status'] && 'lmc' === $r['body']['data']['backend'] && array() === $r['body']['data']['redirects'], $r );
$r     = lmc_op( 'redirects.create', array( 'source' => '/Old-Page/', 'target' => '/new-place', 'code' => 301 ) );
$red_a = 200 === $r['status'] ? $r['body']['data']['redirect'] : null;
lmc_check( 'redirects.create: stored with a clean source', $red_a && '/old-page' === $red_a['source'] && '/new-place' === $red_a['target'] && 301 === $red_a['code'], $r );
$hit = Redirects::find( '/OLD-PAGE/?utm_source=x' );
lmc_check( 'redirect matches ignoring case, slash and query; the query is passed on', $hit && 301 === $hit['code'] && home_url( '/new-place' ) . '?utm_source=x' === Redirects::destination( $hit ), $hit );
lmc_check( 'other addresses don’t match', null === Redirects::find( '/old-page-2' ) && null === Redirects::find( '/' ) );
$r = lmc_op( 'redirects.create', array( 'source' => '/old-page', 'target' => '/elsewhere' ) );
lmc_check( 'redirects.create: the same source twice refused', 409 === $r['status'] && 'exists' === $r['body']['error']['code'] && $red_a['id'] === $r['body']['error']['details']['id'], $r );
$r = lmc_op( 'redirects.create', array( 'source' => '/new-place', 'target' => home_url( '/old-page/' ) ) );
lmc_check( 'redirects.create: a loop refused', 400 === $r['status'] && 'loop' === $r['body']['error']['code'], $r );
foreach ( array( array( '/c', '/d' ), array( '/b', '/c' ), array( '/a', '/b' ) ) as $pair ) {
	lmc_op( 'redirects.create', array( 'source' => $pair[0], 'target' => $pair[1] ) );
}
lmc_check( 'a chain of 3 is allowed', 4 === count( lmc_op( 'redirects.list' )['body']['data']['redirects'] ) );
$r = lmc_op( 'redirects.create', array( 'source' => '/z', 'target' => '/a' ) );
lmc_check( 'redirects.create: a chain of 4 refused', 400 === $r['status'] && 'chain' === $r['body']['error']['code'], $r );
$r = lmc_op( 'redirects.create', array( 'source' => '/gone', 'code' => 410, 'target' => '/ignored' ) );
lmc_check( 'redirects.create: 410 gone, no target', 200 === $r['status'] && '' === $r['body']['data']['redirect']['target'] && 410 === Redirects::find( '/gone' )['code'], $r );
$r = lmc_op( 'redirects.create', array( 'source' => '/ext', 'target' => 'https://example.org/x?y=1' ) );
lmc_check( 'redirects.create: to another https site', 200 === $r['status'] && 'https://example.org/x?y=1' === Redirects::destination( Redirects::find( '/ext?q=2' ) ), $r );
$bad_targets = array( 'http://example.org/x', 'javascript:alert(1)', '//evil.example/x', 'ftp://example.org', '' );
$refused     = 0;
foreach ( $bad_targets as $target ) {
	$refused += 400 === lmc_op( 'redirects.create', array( 'source' => '/t' . $refused, 'target' => $target ) )['status'] ? 1 : 0;
}
lmc_check( 'redirects.create: http, javascript, protocol-relative and empty targets refused', count( $bad_targets ) === $refused );
$bad_sources = array( '/', 'old', '/wp-admin/x', '/wp-login.php', '/a/../b', 'https://other.example/x', '/' . str_repeat( 'x', 300 ), "/tab\there" );
$refused     = 0;
foreach ( $bad_sources as $source ) {
	$refused += 400 === lmc_op( 'redirects.create', array( 'source' => $source, 'target' => '/x' ) )['status'] ? 1 : 0;
}
lmc_check( 'redirects.create: home, relative, WordPress, dot-dot, other-site, long and whitespace sources refused', count( $bad_sources ) === $refused );
$r = lmc_op( 'redirects.create', array( 'source' => home_url( '/full-address' ), 'target' => '/x' ) );
lmc_check( 'redirects.create: a full address on this site becomes its path', 200 === $r['status'] && '/full-address' === $r['body']['data']['redirect']['source'], $r );
$about_path = wp_make_link_relative( get_permalink( $about_id ) );
$r          = lmc_op( 'redirects.create', array( 'source' => $about_path, 'target' => '/x' ) );
lmc_check( 'redirects.create: a live page’s address needs force', 409 === $r['status'] && 'live_page' === $r['body']['error']['code'] && $about_id === $r['body']['error']['details']['id'], $r );
$r     = lmc_op( 'redirects.create', array( 'source' => $about_path, 'target' => '/x', 'force' => true ) );
$red_f = 200 === $r['status'] ? $r['body']['data']['redirect'] : null;
lmc_check( 'redirects.create: forced over a live page', $red_f && null !== Redirects::find( $about_path ), $r );
$r = lmc_op( 'redirects.delete', array( 'id' => $red_f['id'] ) );
lmc_check( 'redirects.delete: gone from the list and the map, logged', 200 === $r['status'] && null === Redirects::find( $about_path ) && 'redirects.delete' === Log::recent( 1 )[0]['op'], $r );
lmc_check( 'redirects.delete: unknown ID', 404 === lmc_op( 'redirects.delete', array( 'id' => 99999 ) )['status'] );

$settings                              = Settings::get();
$settings['scopes']['redirects.write'] = false;
Settings::save( $settings );
$r = lmc_op( 'redirects.create', array( 'source' => '/off', 'target' => '/x' ) );
lmc_check( 'redirects switched off: create refused, list works, existing redirects keep working', 403 === $r['status'] && 200 === lmc_op( 'redirects.list' )['status'] && null !== Redirects::find( '/old-page' ) );
Settings::save( $all_on );

// Schema.
$lmc_set_query = static function ( $vars ) {
	$GLOBALS['wp_query']     = new WP_Query( $vars );
	$GLOBALS['wp_the_query'] = $GLOBALS['wp_query'];
};
$front_vars = 'page' === get_option( 'show_on_front' ) ? array( 'page_id' => (int) get_option( 'page_on_front' ) ) : array();
$schema     = array(
	'@context' => 'https://schema.org',
	'@type'    => 'Plumber',
	'name'     => 'Acme </script><script>alert(1)</script> & Sons',
	'address'  => array(
		'@type'         => 'PostalAddress',
		'streetAddress' => '1 Main St',
	),
);
$r = lmc_op( 'schema.get' );
lmc_check( 'schema.get: nothing yet', 200 === $r['status'] && null === $r['body']['data']['schema'], $r );
lmc_check( 'schema.set: no @context refused', 400 === lmc_op( 'schema.set', array( 'json' => array( '@type' => 'Plumber' ) ) )['status'] );
lmc_check( 'schema.set: a list refused', 400 === lmc_op( 'schema.set', array( 'json' => array( $schema ) ) )['status'] );
lmc_check( 'schema.set: over 20 KB refused', 400 === lmc_op( 'schema.set', array( 'json' => array_merge( $schema, array( 'description' => str_repeat( 'x', 21000 ) ) ) ) )['status'] );
$r = lmc_op( 'schema.set', array( 'json' => wp_json_encode( $schema ) ) );
lmc_check( 'schema.set: stored (home page)', 200 === $r['status'] && 'front' === $r['body']['data']['where'] && null === $r['body']['data']['previous'], $r );
$lmc_set_query( $front_vars );
$tag = Schema::tag();
preg_match( '#<script type="application/ld\+json" class="lmc-schema">(.*)</script>#s', $tag, $m );
lmc_check( 'schema printed on the home page, escaped, same data', is_front_page() && 1 === substr_count( $tag, '</script>' ) && false === strpos( $tag, '<script>alert' ) && isset( $m[1] ) && json_decode( $m[1], true ) === $schema, $tag );
$lmc_set_query( array( 'page_id' => $about_id ) );
lmc_check( 'schema not printed on other pages', '' === Schema::tag() );
lmc_op( 'schema.set', array( 'json' => $schema, 'where' => 'all' ) );
lmc_check( 'schema on every page when asked', '' !== Schema::tag() );
$settings                           = Settings::get();
$settings['scopes']['schema.write'] = false;
Settings::save( $settings );
$r = lmc_op( 'schema.get' );
lmc_check( 'schema switched off: not printed, set refused, get says so', '' === Schema::tag() && 403 === lmc_op( 'schema.set', array( 'json' => $schema ) )['status'] && false === $r['body']['data']['printing'], $r );
Settings::save( $all_on );
$r = lmc_op( 'schema.clear' );
lmc_check( 'schema.clear: removed, previous returned', 200 === $r['status'] && true === $r['body']['data']['cleared'] && $schema === $r['body']['data']['previous'] && '' === Schema::tag(), $r );
lmc_check( 'schema.clear again: nothing to remove', false === lmc_op( 'schema.clear' )['body']['data']['cleared'] );
$lmc_set_query( array() );
Settings::save( $settings_before );

// 6c. SEO edits (phase 5). No SEO plugin here: the native adapter, plus each meta adapter's storage.
use LeadMaker\Connector\Native_Seo;
use LeadMaker\Connector\Seo_Ops;

$got = lmc_op( 'seo.get', array( 'id' => $about_id ) )['body']['data'];
lmc_check( 'seo.get: native adapter and its fields', 'none' === $got['seo_plugin'] && array( 'title', 'description', 'canonical', 'noindex' ) === $got['supports'] && null === $got['fields']['title'], $got );

// The log already holds 1,000 rows from section 4, so count by the newest id.
$log_count = static function () {
	return (int) Log::recent( 1 )[0]['id'];
};
$logs_before = $log_count();
$r           = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'About our <b>pool</b> team', 'description' => "Meet   the team\nthat cleans pools." ) ) );
$d           = $r['body']['data'];
lmc_check(
	'seo.update writes the fields, tags and line breaks removed',
	200 === $r['status'] && array( 'title', 'description' ) === $d['changed'] && 'About our pool team' === $d['after']['title'] && 'Meet the team that cleans pools.' === $d['after']['description']
		&& null === $d['before']['title'] && 'About our pool team' === get_post_meta( $about_id, '_lmc_seo_title', true ) && in_array( 'core', $d['purged'], true ) && get_permalink( $about_id ) === $d['url'],
	$r
);
$entry = Log::recent( 1 )[0];
lmc_check( 'seo.update logged', $logs_before + 1 === $log_count() && 'seo.update' === $entry['op'] && 'leadmaker' === $entry['source'] && $about_id === (int) $entry['object_id'] && false !== strpos( $entry['summary'], 'SEO title, meta description' ), $entry );
$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'About our pool team' ) ) );
lmc_check( 'same value again: nothing written, nothing logged', 200 === $r['status'] && array() === $r['body']['data']['changed'] && $logs_before + 1 === $log_count() && array() === $r['body']['data']['purged'], $r );

$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'Overwrite' ), 'expect' => array( 'title' => 'Something older', 'noindex' => false ) ) );
lmc_check(
	'expect differs: conflict with the current values, nothing written',
	409 === $r['status'] && 'conflict' === $r['body']['error']['code'] && array( 'title' ) === $r['body']['error']['details']['fields']
		&& 'About our pool team' === $r['body']['error']['details']['current']['title'] && 'About our pool team' === get_post_meta( $about_id, '_lmc_seo_title', true ),
	$r
);
$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'About the  team' ), 'expect' => array( 'title' => 'About our pool  team', 'description' => 'Meet the team that cleans pools.', 'focus_keyword' => 'ignored: not supported' ) ) );
lmc_check( 'expect matches (spacing ignored): written', 200 === $r['status'] && 'About the team' === $r['body']['data']['after']['title'], $r );

$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => '%%title%% %%sep%% %%date%% | %description%' ) ) );
lmc_check( 'template variables kept intact', 200 === $r['status'] && '%%title%% %%sep%% %%date%% | %description%' === $r['body']['data']['after']['title'] && $r['body']['data']['after']['template'], $r );
$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => '', 'noindex' => true, 'canonical' => str_replace( '://', '://www.', home_url( '/about/' ) ) ) ) );
lmc_check(
	'clearing a field, noindex on, canonical on this site (www allowed)',
	200 === $r['status'] && null === $r['body']['data']['after']['title'] && '' === get_post_meta( $about_id, '_lmc_seo_title', true ) && $r['body']['data']['after']['noindex'] && '1' === get_post_meta( $about_id, '_lmc_noindex', true ),
	$r
);
$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'noindex' => false, 'canonical' => '' ) ) );
lmc_check( 'noindex off removes the key', 200 === $r['status'] && ! $r['body']['data']['after']['noindex'] && ! metadata_exists( 'post', $about_id, '_lmc_noindex' ) && null === $r['body']['data']['after']['canonical'], $r );

$bad = array(
	'focus keyword not supported here' => array( 422, 'unsupported', array( 'focus_keyword' => 'pool' ) ),
	'unknown field'                    => array( 400, 'invalid', array( 'robots' => 'noindex' ) ),
	'no fields'                        => array( 400, 'invalid', array() ),
	'title too long'                   => array( 400, 'invalid', array( 'title' => str_repeat( 'a', 601 ) ) ),
	'canonical on another site'        => array( 400, 'invalid', array( 'canonical' => 'https://evil.example/' ) ),
	'canonical not http'               => array( 400, 'invalid', array( 'canonical' => 'javascript:alert(1)' ) ),
	'noindex not a boolean'            => array( 400, 'invalid', array( 'noindex' => 'yes' ) ),
	'title not text'                   => array( 400, 'invalid', array( 'title' => array( 'x' ) ) ),
);
foreach ( $bad as $name => $case ) {
	$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => $case[2] ) );
	lmc_check( "seo.update refuses: $name", $case[0] === $r['status'] && $case[1] === $r['body']['error']['code'], $r );
}
lmc_check( 'seo.update: drafts editable, trash and unknown ids not', 200 === lmc_op( 'seo.update', array( 'id' => $draft_id, 'fields' => array( 'description' => 'Draft text' ) ) )['status'] && 404 === lmc_op( 'seo.update', array( 'id' => $trash_id, 'fields' => array( 'title' => 'x' ) ) )['status'] && 404 === lmc_op( 'seo.update', array( 'id' => 999999, 'fields' => array( 'title' => 'x' ) ) )['status'] );
lmc_check( 'content.list shows native SEO fields', 'Meet the team that cleans pools.' === lmc_op( 'content.get', array( 'id' => $about_id ) )['body']['data']['seo']['description'] );

// A WordPress user who may not edit the page.
$sub_id = wp_insert_user( array( 'user_login' => 'lmc_sub_' . wp_generate_password( 4, false ), 'user_pass' => wp_generate_password(), 'role' => 'subscriber' ) );
$saved  = get_option( 'lmc_connection' );
update_option( 'lmc_connection', array_merge( $saved, array( 'user_id' => $sub_id ) ), false );
$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'Hacked' ) ) );
lmc_check( 'seo.update runs with the approving user’s capabilities', 403 === $r['status'] && 'forbidden' === $r['body']['error']['code'], $r );
update_option( 'lmc_connection', $saved, false );

$settings                        = Settings::get();
$settings['scopes']['seo.write'] = false;
Settings::save( $settings );
$r = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'x' ) ) );
lmc_check( 'editing switched off: seo.update refused, seo.get still works', 403 === $r['status'] && 'scope_disabled' === $r['body']['error']['code'] && 200 === lmc_op( 'seo.get', array( 'id' => $about_id ) )['status'] );
$settings['scopes']['seo.write'] = true;
Settings::save( $settings );

// What visitors see: the native tags, only without an SEO plugin and with the setting on.
update_post_meta( $about_id, '_lmc_seo_title', 'Pools & <More>' );
update_post_meta( $about_id, '_lmc_noindex', '1' );
update_post_meta( $about_id, '_lmc_canonical', home_url( '/canonical/' ) );
query_posts( array( 'page_id' => $about_id ) );
$native = new Native_Seo();
ob_start();
$native->description();
$printed = ob_get_clean();
$robots  = $native->robots( array( 'max-image-preview' => 'large' ) );
lmc_check(
	'native output: title, description, canonical, noindex',
	Native_Seo::active() && 'Pools &amp; &lt;More&gt;' === $native->title( 'Default' ) && '<meta name="description" content="Meet the team that cleans pools." />' === trim( $printed )
		&& ! empty( $robots['noindex'] ) && 'large' === $robots['max-image-preview'] && home_url( '/canonical/' ) === $native->canonical( 'x', get_post( $about_id ) ),
	array( $native->title( 'Default' ), $printed, $robots )
);
query_posts( array( 'p' => $post_id ) );
lmc_check( 'native output: pages without values keep WordPress’s defaults', 'Default' === $native->title( 'Default' ) && array() === $native->robots( array() ) );
wp_reset_query();
$settings               = Settings::get();
$settings['native_seo'] = false;
Settings::save( $settings );
lmc_check( 'native output off when the site owner turns it off', ! Native_Seo::active() );
$settings['native_seo'] = true;
Settings::save( $settings );

// Each meta adapter's storage (the real SEO plugins are covered by tests/seo-plugins.php).
$seo_post = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Adapter post' ) );
update_post_meta( $seo_post, 'rank_math_robots', array( 'nofollow', 'noarchive' ) );
update_post_meta( $seo_post, 'rank_math_focus_keyword', 'old one, second one' );
$rank_math = Seo_Ops::adapter( 'rankmath' );
$rank_math->set( $seo_post, array( 'noindex' => true, 'focus_keyword' => 'new, keyword' ) );
$robots = get_post_meta( $seo_post, 'rank_math_robots', true );
lmc_check( 'Rank Math: noindex added, other robots kept; first keyword replaced', array( 'nofollow', 'noarchive', 'noindex' ) === $robots && 'new keyword,second one' === get_post_meta( $seo_post, 'rank_math_focus_keyword', true ), array( $robots, get_post_meta( $seo_post, 'rank_math_focus_keyword', true ) ) );
$rank_math->set( $seo_post, array( 'noindex' => false, 'focus_keyword' => '' ) );
lmc_check( 'Rank Math: noindex off keeps the rest; clearing the keyword keeps the others', array( 'nofollow', 'noarchive', 'index' ) === get_post_meta( $seo_post, 'rank_math_robots', true ) && 'second one' === get_post_meta( $seo_post, 'rank_math_focus_keyword', true ) );
update_post_meta( $seo_post, 'rank_math_robots', array( 'noindex' ) );
$rank_math->set( $seo_post, array( 'noindex' => false ) );
lmc_check( 'Rank Math: nothing left goes back to the defaults', ! metadata_exists( 'post', $seo_post, 'rank_math_robots' ) );
$seopress = Seo_Ops::adapter( 'seopress' );
$seopress->set( $seo_post, array( 'noindex' => true, 'title' => 'SP title', 'canonical' => home_url( '/c/' ) ) );
lmc_check( 'SEOPress: noindex stored as yes', 'yes' === get_post_meta( $seo_post, '_seopress_robots_index', true ) && 'SP title' === $seopress->get( $seo_post )['title'] && home_url( '/c/' ) === get_post_meta( $seo_post, '_seopress_robots_canonical', true ) );
$seopress->set( $seo_post, array( 'noindex' => false ) );
lmc_check( 'SEOPress: noindex off removes it', ! metadata_exists( 'post', $seo_post, '_seopress_robots_index' ) );
$tsf = Seo_Ops::adapter( 'tsf' );
$tsf->set( $seo_post, array( 'title' => 'TSF title', 'noindex' => true ) );
lmc_check( 'The SEO Framework: keys and no focus keyword', array( 'title', 'description', 'canonical', 'noindex' ) === $tsf->supports() && 'TSF title' === get_post_meta( $seo_post, '_genesis_title', true ) && '1' === get_post_meta( $seo_post, '_genesis_noindex', true ) );
$yoast = Seo_Ops::adapter( 'yoast' );
$yoast->set( $seo_post, array( 'description' => 'Yoast "quoted" \\ text', 'focus_keyword' => 'pool' ) );
lmc_check( 'Yoast: meta written as is (slashes kept); no Yoast loaded is fine', 'Yoast "quoted" \\ text' === get_post_meta( $seo_post, '_yoast_wpseo_metadesc', true ) && 'pool' === $yoast->get( $seo_post )['focus_keyword'] );
$aioseo = Seo_Ops::adapter( 'aioseo' )->set( $seo_post, array( 'title' => 'x' ) );
lmc_check( 'All in One SEO not loaded: writes refused, not guessed', is_wp_error( $aioseo ) && 'unsupported' === $aioseo->get_error_code() );

update_post_meta( $post_id, '_yoast_wpseo_title', '%%title%% %%sep%% %%sitename%%' );
update_post_meta( $post_id, '_yoast_wpseo_metadesc', 'Keep your pool clean.' );
update_post_meta( $post_id, '_yoast_wpseo_meta-robots-noindex', '1' );
update_post_meta( $post_id, '_yoast_wpseo_focuskw', 'pool' );
// An SEO plugin LeadMaker knows but can't edit: nothing is written, and our own tags stay off.
define( 'SLIM_SEO_VER', '4.1.0' );
$other = lmc_op( 'site.info' )['body']['data']['seo_plugin'];
lmc_check( 'another SEO plugin is reported as "other" with its name', 'other' === $other['slug'] && 'Slim SEO' === $other['name'] && '4.1.0' === $other['version'] && array() === $other['supports'] && null === $other['native_output'], $other );
$kept = (string) get_post_meta( $about_id, '_lmc_seo_title', true );
$r    = lmc_op( 'seo.update', array( 'id' => $about_id, 'fields' => array( 'title' => 'Not written' ) ) );
lmc_check( 'another SEO plugin: seo.update refused, nothing written', 422 === $r['status'] && 'unsupported' === $r['body']['error']['code'] && (string) get_post_meta( $about_id, '_lmc_seo_title', true ) === $kept, $r );
lmc_check( 'another SEO plugin: our own SEO tags are off, fields read as empty', ! LeadMaker\Connector\Native_Seo::active() && null === lmc_op( 'seo.get', array( 'id' => $about_id ) )['body']['data']['fields']['title'] );

define( 'WPSEO_VERSION', '26.1' );
$info = lmc_op( 'site.info' )['body']['data'];
lmc_check( 'Yoast detected', 'yoast' === $info['seo_plugin']['slug'] && 'Yoast SEO' === $info['seo_plugin']['name'] && $info['seo_plugin']['supports_focus'] && home_url( '/sitemap_index.xml' ) === $info['sitemaps']['seo_plugin'], $info['seo_plugin'] );
$items = lmc_op( 'content.list', array( 'types' => array( 'post' ), 'per_page' => 100 ) )['body']['data']['items'];
$seo   = array_values( array_filter( $items, static function ( $i ) use ( $post_id ) { return $i['id'] === $post_id; } ) )[0]['seo'];
lmc_check( 'content.list carries Yoast fields', $seo['template'] && 'Keep your pool clean.' === $seo['description'] && $seo['noindex'] && 'pool' === $seo['focus_keyword'], $seo );

// The site owner switches reading off.
$settings                           = Settings::get();
$settings['scopes']['content.read'] = false;
Settings::save( $settings );
$r = lmc_op( 'content.list' );
lmc_check( 'reading switched off: content ops refused', 403 === $r['status'] && 'scope_disabled' === $r['body']['error']['code'] && 200 === lmc_op( 'ping' )['status'] );
$settings['scopes']['content.read'] = true;
Settings::save( $settings );

// Events to LeadMaker are signed.
$_POST    = array( 'lmc_scopes' => array( 'content.read', 'seo.write', 'posts.write' ) );
$_REQUEST = array( '_wpnonce' => wp_create_nonce( 'lmc_save_settings' ) );
lmc_run( array( $admin, 'handle_save_settings' ) );
$event = lmc_last_http( '/api/wp/events' );
$eh    = $event ? array_change_key_case( $event['headers'], CASE_LOWER ) : array();
lmc_check(
	'scope change sends a signed event',
	$event && 'scopes_changed' === json_decode( $event['body'], true )['event'] && home_url() === json_decode( $event['body'], true )['site']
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

// 6d. LeadMaker unreachable: nothing changes for visitors or admins, nothing is lost.
use LeadMaker\Connector\Connection;
use LeadMaker\Connector\Updater;

$GLOBALS['lmc_api_down']  = true;
$GLOBALS['lmc_http_down'] = array();
lmc_check( 'LeadMaker down: an event fails quietly', false === Connection::send_event( 'test' ) );
delete_site_transient( Updater::TRANSIENT );
lmc_check( 'LeadMaker down: the update check answers nothing', null === Updater::release( true ) );
$asked = count( $GLOBALS['lmc_http_down'] );
Updater::release();
lmc_check( 'LeadMaker down: a failed update check is remembered, not repeated on every page', count( $GLOBALS['lmc_http_down'] ) === $asked, $GLOBALS['lmc_http_down'] );
ob_start();
try {
	Plugin::instance()->admin->render();
	$down_ok = true;
} catch ( Throwable $e ) {
	$down_ok = $e->getMessage();
}
$down_html = ob_get_clean();
lmc_check( 'LeadMaker down: the settings page still shows the connection', true === $down_ok && false !== strpos( $down_html, 'Acme Ltd' ), is_string( $down_ok ) ? $down_ok : substr( wp_strip_all_tags( $down_html ), 0, 300 ) );
deactivate_plugins( $plugin );
activate_plugin( $plugin );
lmc_check( 'LeadMaker down: deactivating and activating again keeps the connection', is_plugin_active( $plugin ) && is_connected() );
$r = Router::handle( lmc_signed( $ping ), $ping );
lmc_check( 'LeadMaker down: its requests to the site still work', 200 === $r['status'], $r );
$GLOBALS['lmc_api_down'] = false;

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
$lmc_cron = array();
foreach ( (array) _get_cron_array() as $lmc_hooks ) {
	foreach ( array_keys( (array) $lmc_hooks ) as $lmc_hook ) {
		if ( 0 === strpos( (string) $lmc_hook, 'lmc_' ) || 0 === strpos( (string) $lmc_hook, 'leadmaker_' ) ) {
			$lmc_cron[] = $lmc_hook;
		}
	}
}
lmc_check( 'uninstall leaves no scheduled events', empty( $lmc_cron ), $lmc_cron );
lmc_check( 'uninstall removes the native SEO fields and LeadMaker’s markers, keeps the posts', 'publish' === get_post_status( $pub['id'] ) &&  0 === (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key LIKE '\_lmc\_%'" ) );

$deleted = delete_plugins( array( $plugin ) );
lmc_check( 'plugin files delete cleanly', true === $deleted && ! file_exists( WP_PLUGIN_DIR . '/leadmaker-connector' ), is_wp_error( $deleted ) ? $deleted->get_error_message() : $deleted );

lmc_check( 'no PHP notices from the plugin', empty( $lmc_notices ), $lmc_notices );
