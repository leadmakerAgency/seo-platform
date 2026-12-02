<?php
/**
 * SEO adapter test against a real SEO plugin, run inside WordPress Playground by
 * bin/test-seo.mjs (one run per SEO plugin, installed from wordpress.org by the blueprint):
 *
 *   --define LMC_TEST_SEO yoast|rankmath|aioseo|seopress|tsf|none
 *
 * Writes through Seo_Ops::update() the way a signed seo.update does, then renders the page's
 * <head> through the SEO plugin itself and checks that visitors see the new title, meta
 * description, canonical and noindex. Prints "LMC_RESULT {json}" like tests/smoke.php.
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
				'wp'      => isset( $GLOBALS['wp_version'] ) ? $GLOBALS['wp_version'] : '?',
				'php'     => PHP_VERSION,
				'seo'     => isset( $GLOBALS['lmc_seo_version'] ) ? $GLOBALS['lmc_seo_version'] : null,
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
require_once ABSPATH . 'wp-admin/includes/plugin.php';

use LeadMaker\Connector\Environment;
use LeadMaker\Connector\Seo_Ops;
use LeadMaker\Connector\Seo_Reader;

$slug   = LMC_TEST_SEO;
$active = activate_plugin( 'leadmaker-connector/leadmaker-connector.php' );
lmc_check( 'LeadMaker Connector activates next to the SEO plugin', null === $active, is_wp_error( $active ) ? $active->get_error_message() : $active );
$GLOBALS['lmc_seo_version'] = Environment::seo_plugin()['version'];
lmc_check( "SEO plugin detected: $slug", $slug === Environment::seo_plugin()['slug'], Environment::seo_plugin() );

$admin = get_users( array( 'role' => 'administrator', 'number' => 1 ) )[0];
wp_set_current_user( $admin->ID );
$adapter  = Seo_Ops::adapter();
$supports = $adapter->supports();
$focus    = in_array( 'focus_keyword', $supports, true );
lmc_check( 'adapter matches the plugin', $slug === $adapter->slug() && Seo_Reader::supports_focus( $slug ) === $focus, $supports );

$body   = trim( str_repeat( 'Clear water and clean filters all summer long. ', 40 ) );
$indexed = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Pool care basics', 'post_content' => $body ) );
$hidden  = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'Private offers', 'post_content' => $body ) );

/*
 * The page's <head>, as a visitor gets it. SEO plugins remember the first page they render in
 * a request, so each run renders one page only: bin/test-seo.mjs runs this file twice per
 * plugin (LMC_TEST_RENDER indexed, then hidden).
 */
function lmc_head( $query ) {
	remove_action( 'template_redirect', 'redirect_canonical' );
	wp( $query );
	do_action( 'template_redirect' );
	ob_start();
	wp_head();
	return ob_get_clean();
}

// The SEO tags of a <head>, for failure messages.
function lmc_tags( $head ) {
	preg_match_all( '#<title[^>]*>.*?</title>|<meta name=["\'](?:robots|description)["\'][^>]*>|<link rel=["\']canonical["\'][^>]*>#s', $head, $m );
	return implode( ' ', $m[0] ) . ' · document title: ' . wp_get_document_title();
}

// Some setups print <title> in wp_head, block themes print wp_get_document_title() elsewhere.
function lmc_title_is( $head, $expected ) {
	$expected = esc_html( $expected );
	if ( preg_match( '#<title[^>]*>(.*?)</title>#s', $head, $m ) ) {
		return trim( $m[1] ) === $expected;
	}
	return trim( wp_get_document_title() ) === $expected;
}

if ( defined( 'LMC_TEST_RENDER' ) && 'hidden' === LMC_TEST_RENDER ) {
	$r = Seo_Ops::update( array( 'id' => $hidden, 'fields' => array( 'title' => 'LMC Hidden page', 'description' => 'LMC hidden description.', 'noindex' => true ) ) );
	lmc_check( 'seo.update succeeds', is_array( $r ), is_wp_error( $r ) ? $r->get_error_message() : $r );
	$head = lmc_head( 'page_id=' . $hidden );
	lmc_check( 'noindexed page says noindex', 1 === preg_match( '#<meta name=["\']robots["\'] content=["\'][^"\']*noindex#', $head ), lmc_tags( $head ) );
	lmc_check( 'noindexed page shows its own title', lmc_title_is( $head, 'LMC Hidden page' ), lmc_tags( $head ) );
	return;
}

// 1. Round trip of every supported field.
$fields = array(
	'title'       => 'LMC Title 101 | Pool care',
	'description' => 'LMC description: how to keep a pool clean in summer.',
	'canonical'   => home_url( '/pool-care-canonical/' ),
	'noindex'     => false,
);
if ( $focus ) {
	$fields['focus_keyword'] = 'pool care';
}
$r = Seo_Ops::update( array( 'id' => $indexed, 'fields' => $fields ) );
lmc_check( 'seo.update succeeds', is_array( $r ) && ! empty( $r['changed'] ), is_wp_error( $r ) ? $r->get_error_message() : $r );
$after = $adapter->get( $indexed );
lmc_check(
	'round trip: what we wrote is what the plugin stores',
	$fields['title'] === $after['title'] && $fields['description'] === $after['description'] && $fields['canonical'] === $after['canonical'] && ! $after['noindex']
		&& ( ! $focus || 'pool care' === $after['focus_keyword'] ),
	$after
);

// 2. Noindex on and off; other robots values survive (Rank Math keeps an array).
if ( 'rankmath' === $slug ) {
	update_post_meta( $hidden, 'rank_math_robots', array( 'nofollow' ) );
}
$r = Seo_Ops::update( array( 'id' => $hidden, 'fields' => array( 'title' => 'LMC Hidden page', 'noindex' => true ) ) );
lmc_check( 'noindex on', ! is_wp_error( $r ) && $adapter->get( $hidden )['noindex'], is_wp_error( $r ) ? $r->get_error_message() : $adapter->get( $hidden ) );
if ( 'rankmath' === $slug ) {
	lmc_check( 'Rank Math: nofollow kept', in_array( 'nofollow', (array) get_post_meta( $hidden, 'rank_math_robots', true ), true ), get_post_meta( $hidden, 'rank_math_robots', true ) );
}
$toggle = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Toggle', 'post_content' => $body ) );
Seo_Ops::update( array( 'id' => $toggle, 'fields' => array( 'noindex' => true ) ) );
Seo_Ops::update( array( 'id' => $toggle, 'fields' => array( 'noindex' => false ) ) );
lmc_check( 'noindex off again', ! $adapter->get( $toggle )['noindex'], $adapter->get( $toggle ) );

// 3. Clearing falls back to the plugin's template.
$cleared = wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_title' => 'Cleared post', 'post_content' => $body ) );
Seo_Ops::update( array( 'id' => $cleared, 'fields' => array( 'title' => 'LMC Temporary', 'description' => 'LMC temporary description' ) ) );
$r = Seo_Ops::update( array( 'id' => $cleared, 'fields' => array( 'title' => '', 'description' => '' ) ) );
$c = $adapter->get( $cleared );
lmc_check( 'clearing removes our values', ! is_wp_error( $r ) && null === $c['title'] && null === $c['description'], $c );

// 4. A conflict leaves the site alone.
$r = Seo_Ops::update( array( 'id' => $indexed, 'fields' => array( 'title' => 'LMC Overwrite' ), 'expect' => array( 'title' => 'Old title' ) ) );
lmc_check( 'conflict detected', is_wp_error( $r ) && 'conflict' === $r->get_error_code() && $fields['title'] === $adapter->get( $indexed )['title'], is_wp_error( $r ) ? $r->get_error_code() : $r );

// 5. Template variables pass through untouched.
if ( in_array( $slug, array( 'yoast', 'rankmath', 'seopress' ), true ) ) {
	$vars = array(
		'yoast'    => '%%title%% %%sep%% %%sitename%%',
		'rankmath' => '%title% %sep% %sitename%',
		'seopress' => '%%post_title%% %%sep%% %%sitetitle%%',
	);
	Seo_Ops::update( array( 'id' => $cleared, 'fields' => array( 'title' => $vars[ $slug ] ) ) );
	$t = $adapter->get( $cleared );
	lmc_check( 'template variables stored as typed', $vars[ $slug ] === $t['title'] && $t['template'], $t );
	Seo_Ops::update( array( 'id' => $cleared, 'fields' => array( 'title' => '' ) ) );
}

// 6. Yoast renders from its indexables table: the rows must follow at once (its meta surface
// memoises the first page per request, so read the stored rows).
if ( 'yoast' === $slug && function_exists( 'YoastSEO' ) ) {
	$repo = YoastSEO()->classes->get( 'Yoast\WP\SEO\Repositories\Indexable_Repository' );
	$row  = $repo->find_by_id_and_type( $indexed, 'post', false );
	lmc_check( 'Yoast indexable updated: title and description', $row && $fields['title'] === $row->title && $fields['description'] === $row->description, $row ? array( $row->title, $row->description ) : null );
	$row = $repo->find_by_id_and_type( $cleared, 'post', false );
	lmc_check( 'Yoast indexable: cleared title back to the template', $row && null === $row->title && null === $row->description, $row ? array( $row->title, $row->description ) : null );
	$row = $repo->find_by_id_and_type( $hidden, 'post', false );
	lmc_check( 'Yoast indexable updated: noindex', $row && (bool) $row->is_robots_noindex, $row ? $row->is_robots_noindex : null );
	$row = $repo->find_by_id_and_type( $toggle, 'post', false );
	lmc_check( 'Yoast indexable: noindex off again', $row && ! $row->is_robots_noindex, $row ? $row->is_robots_noindex : null );
}

// 7. What visitors see: the <head> the SEO plugin prints (see lmc_head()).
$head = lmc_head( 'p=' . $indexed );
lmc_check( 'page shows the new title', lmc_title_is( $head, 'LMC Title 101 | Pool care' ), lmc_tags( $head ) );
lmc_check( 'page shows the new meta description', 1 === preg_match( '#<meta name=["\']description["\'] content=["\']LMC description: how to keep a pool clean in summer\.["\']#', $head ), lmc_tags( $head ) );
lmc_check( 'page shows the canonical', 1 === preg_match( '#<link rel=["\']canonical["\'] href=["\'][^"\']*pool-care-canonical/#', $head ), lmc_tags( $head ) );
lmc_check( 'indexed page has no noindex', 0 === preg_match( '#<meta name=["\']robots["\'] content=["\'][^"\']*noindex#', $head ), lmc_tags( $head ) );
