<?php
/**
 * Options access: typed getters and sanitising setters.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Reads and writes the plugin's options.
 */
final class Settings {

	const OPTION_SETTINGS   = 'lmc_settings';
	const OPTION_CONNECTION = 'lmc_connection';
	const OPTION_SECRET     = 'lmc_secret';
	const OPTION_SITE_KEY   = 'lmc_site_key';
	const OPTION_DB_VERSION = 'lmc_db_version';
	const OPTION_VERSION    = 'lmc_version';

	/**
	 * Every option the plugin owns (used by uninstall and tests).
	 */
	const ALL_OPTIONS = array(
		self::OPTION_SETTINGS,
		self::OPTION_CONNECTION,
		self::OPTION_SECRET,
		self::OPTION_SITE_KEY,
		self::OPTION_DB_VERSION,
		self::OPTION_VERSION,
		'lmc_schema',
		'lmc_redirect_map',
	);

	/**
	 * What LeadMaker may do on this site. Each can be switched off by the site owner.
	 */
	const SCOPES = array( 'content.read', 'seo.write', 'posts.write', 'redirects.write', 'schema.write' );

	/**
	 * Default settings.
	 *
	 * @return array
	 */
	public static function defaults() {
		return array(
			'scopes'     => array_fill_keys( self::SCOPES, true ),
			'schema'     => false,
			'native_seo' => true,
		);
	}

	/**
	 * The settings, merged with defaults; a corrupt option falls back to defaults.
	 *
	 * @return array
	 */
	public static function get() {
		$stored   = get_option( self::OPTION_SETTINGS, array() );
		$defaults = self::defaults();
		if ( ! is_array( $stored ) ) {
			return $defaults;
		}
		return self::sanitize( $stored );
	}

	/**
	 * Clean a settings array.
	 *
	 * @param mixed $input Raw settings.
	 * @return array
	 */
	public static function sanitize( $input ) {
		$defaults = self::defaults();
		$input    = is_array( $input ) ? $input : array();
		$scopes   = isset( $input['scopes'] ) && is_array( $input['scopes'] ) ? $input['scopes'] : array();

		$clean = array( 'scopes' => array() );
		foreach ( self::SCOPES as $scope ) {
			$clean['scopes'][ $scope ] = array_key_exists( $scope, $scopes ) ? (bool) $scopes[ $scope ] : $defaults['scopes'][ $scope ];
		}
		$clean['schema']     = isset( $input['schema'] ) ? (bool) $input['schema'] : $defaults['schema'];
		$clean['native_seo'] = isset( $input['native_seo'] ) ? (bool) $input['native_seo'] : $defaults['native_seo'];
		return $clean;
	}

	/**
	 * Save settings (small, so autoloaded).
	 *
	 * @param array $settings Settings.
	 * @return void
	 */
	public static function save( $settings ) {
		update_option( self::OPTION_SETTINGS, self::sanitize( $settings ), true );
	}

	/**
	 * Whether a scope is on.
	 *
	 * @param string $scope Scope name.
	 * @return bool
	 */
	public static function scope_enabled( $scope ) {
		$settings = self::get();
		return ! empty( $settings['scopes'][ $scope ] );
	}

	/**
	 * The stored connection, or null when not connected (or the option is corrupt).
	 *
	 * @return array|null
	 */
	public static function connection() {
		$connection = get_option( self::OPTION_CONNECTION, null );
		if ( ! is_array( $connection ) || empty( $connection['connection_id'] ) ) {
			return null;
		}
		return array(
			'connection_id' => sanitize_text_field( (string) $connection['connection_id'] ),
			'client_name'   => isset( $connection['client_name'] ) ? sanitize_text_field( (string) $connection['client_name'] ) : '',
			'connected_at'  => isset( $connection['connected_at'] ) ? (int) $connection['connected_at'] : 0,
			'user_id'       => isset( $connection['user_id'] ) ? (int) $connection['user_id'] : 0,
			'api_base'      => isset( $connection['api_base'] ) ? esc_url_raw( (string) $connection['api_base'] ) : '',
			'media_hosts'   => isset( $connection['media_hosts'] ) && is_array( $connection['media_hosts'] ) ? self::clean_hosts( $connection['media_hosts'] ) : array(),
		);
	}

	/**
	 * Host names, lower case; anything that isn't a plain public host name is dropped.
	 *
	 * @param array $hosts Hosts.
	 * @return string[]
	 */
	public static function clean_hosts( $hosts ) {
		$out = array();
		foreach ( array_slice( (array) $hosts, 0, 5 ) as $host ) {
			$host = strtolower( trim( (string) $host ) );
			if ( 1 === preg_match( '/^[a-z0-9-]+(\.[a-z0-9-]+)+$/', $host ) ) {
				$out[] = $host;
			}
		}
		return array_values( array_unique( $out ) );
	}

	/**
	 * The hosts LeadMaker may send images from (its storage), named when the site connected.
	 *
	 * @return string[]
	 */
	public static function media_hosts() {
		$connection = self::connection();
		return $connection ? $connection['media_hosts'] : array();
	}

	/**
	 * Whether the site has both a connection and a secret.
	 *
	 * @return bool
	 */
	public static function is_connected() {
		return null !== self::connection() && '' !== self::secret();
	}

	/**
	 * The shared secret (base64), or an empty string. Never shown in the UI.
	 *
	 * @return string
	 */
	public static function secret() {
		$secret = get_option( self::OPTION_SECRET, '' );
		return is_string( $secret ) ? $secret : '';
	}

	/**
	 * Store a connection and its secret (neither autoloaded).
	 *
	 * @param array  $connection Connection facts.
	 * @param string $secret     Base64 secret.
	 * @return void
	 */
	public static function save_connection( $connection, $secret ) {
		update_option( self::OPTION_CONNECTION, $connection, false );
		update_option( self::OPTION_SECRET, (string) $secret, false );
	}

	/**
	 * Forget the connection and its secret.
	 *
	 * @return void
	 */
	public static function clear_connection() {
		delete_option( self::OPTION_CONNECTION );
		delete_option( self::OPTION_SECRET );
	}

	/**
	 * A random, stable ID for this install, made on first use.
	 *
	 * @return string
	 */
	public static function site_key() {
		$key = get_option( self::OPTION_SITE_KEY, '' );
		if ( ! is_string( $key ) || 1 !== preg_match( '/^[a-f0-9]{32}$/', $key ) ) {
			$key = bin2hex( random_bytes( 16 ) );
			update_option( self::OPTION_SITE_KEY, $key, false );
		}
		return $key;
	}
}
