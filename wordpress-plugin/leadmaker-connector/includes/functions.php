<?php
/**
 * Small helpers.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * The LeadMaker API base URL, without a trailing slash.
 *
 * LEADMAKER_CONNECTOR_API_BASE (wp-config.php, for staging) is used only when
 * it is a valid https URL; anything else falls back to production. On a local
 * or development site (WP_ENVIRONMENT_TYPE), http://localhost:port is allowed
 * too, for testing against a local LeadMaker.
 *
 * @return string
 */
function api_base() {
	if ( ! defined( 'LEADMAKER_CONNECTOR_API_BASE' ) ) {
		return DEFAULT_API_BASE;
	}
	$base   = untrailingslashit( trim( (string) constant( 'LEADMAKER_CONNECTOR_API_BASE' ) ) );
	$scheme = wp_parse_url( $base, PHP_URL_SCHEME );
	$host   = (string) wp_parse_url( $base, PHP_URL_HOST );

	if ( 'https' === $scheme && wp_http_validate_url( $base ) ) {
		return $base;
	}
	$local = in_array( wp_get_environment_type(), array( 'local', 'development' ), true );
	if ( $local && in_array( $scheme, array( 'http', 'https' ), true ) && in_array( $host, array( 'localhost', '127.0.0.1' ), true ) ) {
		return $base;
	}
	return DEFAULT_API_BASE;
}

/**
 * Normalise a connection code typed or pasted by a person.
 *
 * Accepts "lmc7f3kq9xp", "LMC-7F3K-Q9XP", "7F3K Q9XP" and so on. Returns
 * "LMC-XXXX-XXXX" or an empty string when the input can't be a code.
 * Codes use Crockford base32 without I, L, O and U.
 *
 * @param string $raw The input.
 * @return string
 */
function normalize_code( $raw ) {
	$clean = strtoupper( (string) preg_replace( '/[^A-Za-z0-9]/', '', (string) $raw ) );
	if ( 0 === strpos( $clean, 'LMC' ) && strlen( $clean ) === 11 ) {
		$clean = substr( $clean, 3 );
	}
	if ( 1 !== preg_match( '/^[0-9A-HJKMNP-TV-Z]{8}$/', $clean ) ) {
		return '';
	}
	return 'LMC-' . substr( $clean, 0, 4 ) . '-' . substr( $clean, 4, 4 );
}

/**
 * Whether this site is connected to LeadMaker.
 *
 * @return bool
 */
function is_connected() {
	return Settings::is_connected();
}

/**
 * The URL of our admin page.
 *
 * @param array $args Extra query arguments.
 * @return string
 */
function admin_page_url( $args = array() ) {
	return add_query_arg( array_merge( array( 'page' => 'leadmaker-connector' ), $args ), admin_url( 'admin.php' ) );
}

/**
 * URL of a file inside the plugin.
 *
 * @param string $path Relative path, e.g. "assets/admin.css".
 * @return string
 */
function asset_url( $path ) {
	return plugins_url( $path, FILE );
}
