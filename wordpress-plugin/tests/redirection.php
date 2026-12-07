<?php
/**
 * Redirects through the real Redirection plugin, run inside WordPress Playground by
 * bin/test-redirection.mjs (the blueprint installs Redirection from wordpress.org).
 * Prints "LMC_RESULT {json}" like tests/smoke.php.
 *
 * @package LeadMaker\Connector
 */

// phpcs:disable -- test harness, not shipped.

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
				'redirection' => get_option( 'redirection_options' )['database'] ?? null,
				'passed'      => count( $lmc_results ) - count( $failed ),
				'failed'      => $failed,
				'notices'     => $lmc_notices,
			)
		) . "\n";
	}
);
function lmc_check( $name, $ok, $detail = '' ) {
	$GLOBALS['lmc_results'][] = array( $name, (bool) $ok, $ok ? '' : ( is_string( $detail ) ? $detail : json_encode( $detail ) ) );
}

require '/wordpress/wp-load.php';
error_reporting( E_ALL );
require_once ABSPATH . 'wp-admin/includes/plugin.php';
activate_plugin( 'leadmaker-connector/leadmaker-connector.php' );

use LeadMaker\Connector\Redirects;

lmc_check( 'Redirection active, not set up yet: our own table', is_plugin_active( 'redirection/redirection.php' ) && 'lmc' === Redirects::backend() );

// Finish Redirection's setup the way its wizard does: create its tables.
$installer = null;
foreach ( glob( WP_PLUGIN_DIR . '/redirection/includes/database/schema/class-latest.php' ) as $file ) {
	require_once $file;
}
foreach ( get_declared_classes() as $class ) {
	if ( preg_match( '/(^|\\\\)Latest$/', $class ) && method_exists( $class, 'install' ) ) {
		$installer = $class;
	}
}
$done = $installer ? ( new $installer() )->install() : false;
lmc_check( 'Redirection tables created', true === $done || null === $done, $done );

lmc_check( 'Redirection set up: LeadMaker uses it', 'redirection' === Redirects::backend() );

$r = Redirects::create( array( 'source' => '/old-page/', 'target' => '/new-place', 'code' => 301 ) );
lmc_check( 'create: into Redirection', ! is_wp_error( $r ) && 'redirection' === $r['backend'] && $r['redirect']['id'] > 0, $r );
$id    = is_wp_error( $r ) ? 0 : $r['redirect']['id'];
$item  = Red_Item::get_by_id( $id );
$group = $item ? Red_Group::get( $item->get_group_id() ) : null;
lmc_check( 'it sits in the "LeadMaker" group, enabled, 301 to /new-place', $item && $group && 'LeadMaker' === $group->get_name() && $item->is_enabled() && 301 === (int) $item->get_action_code() && '/new-place' === $item->get_action_data(), $item ? $item->to_json() : null );
$found = Red_Item::get_for_matched_url( '/old-page' );
lmc_check( 'Redirection finds it for the old address', is_array( $found ) && in_array( $id, array_map( static function ( $i ) { return $i->get_id(); }, $found ), true ), count( (array) $found ) );
$found = Red_Item::get_for_matched_url( '/Old-Page/' );
lmc_check( 'and with another case and a trailing slash', is_array( $found ) && count( $found ) > 0 );

$r = Redirects::create( array( 'source' => '/gone', 'code' => 410 ) );
$gone = is_wp_error( $r ) ? null : Red_Item::get_by_id( $r['redirect']['id'] );
lmc_check( 'create 410: an error action', $gone && 'error' === $gone->get_action_type() && 410 === (int) $gone->get_action_code(), $r );

$list = Redirects::list_items();
lmc_check( 'list: our group only, with targets', 'redirection' === $list['backend'] && 2 === count( $list['redirects'] ) && '/new-place' === $list['redirects'][1]['target'] && '' === $list['redirects'][0]['target'], $list );

// A redirect the site owner made in another group.
$other = Red_Item::create( array( 'url' => '/theirs', 'match_type' => 'url', 'action_type' => 'url', 'action_code' => 301, 'action_data' => array( 'url' => '/x' ), 'group_id' => 1 ) );
lmc_check( 'the site owner’s own redirect exists', ! is_wp_error( $other ) );
$r = Redirects::create( array( 'source' => '/theirs', 'target' => '/y' ) );
lmc_check( 'create: refused when Redirection already redirects that address', is_wp_error( $r ) && 'exists' === $r->get_error_code(), $r );
$r = Redirects::delete( array( 'id' => is_wp_error( $other ) ? 0 : $other->get_id() ) );
lmc_check( 'delete: the site owner’s redirects are not ours to delete', is_wp_error( $r ) && 'not_found' === $r->get_error_code() && false !== Red_Item::get_by_id( $other->get_id() ) );
$r = Redirects::create( array( 'source' => '/new-place', 'target' => '/old-page' ) );
lmc_check( 'create: loop refused', is_wp_error( $r ) && 'loop' === $r->get_error_code() );

$r = Redirects::delete( array( 'id' => $id ) );
lmc_check( 'delete: removed from Redirection', ! is_wp_error( $r ) && false === Red_Item::get_by_id( $id ), $r );
lmc_check( 'our own table stays empty', array() === get_option( 'lmc_redirect_map', array() ) && null === Redirects::find( '/old-page' ) );
