<?php
/**
 * Updates from LeadMaker, shown on WordPress's normal Updates screen.
 *
 * This plugin isn't on WordPress.org, so it asks LeadMaker whether a newer version exists
 * (sending only its own version and the WordPress and PHP versions). Before WordPress installs
 * a package, the plugin downloads it itself and checks that LeadMaker signed it: the Ed25519
 * signature must match one of the public keys built into the plugin (PUBLIC_KEYS). Anything
 * else is refused and the installed version stays.
 *
 *   message   = "leadmaker-connector\n" + version + "\n" + hex(sha384(zip))
 *   signature = hex(Ed25519(LeadMaker's private key, message))
 *
 * The version is signed too, and must be newer than the installed one, so an old release
 * can't be passed off as an update.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Update checks and signature verification.
 */
final class Updater {

	const SLUG      = 'leadmaker-connector';
	const TRANSIENT = 'lmc_update_info';

	/** Seconds an answer from LeadMaker is reused. */
	const CACHE_OK = 21600;

	/** Seconds before asking again after LeadMaker couldn't be reached. */
	const CACHE_FAILED = 1800;

	/**
	 * Register hooks. Nothing is requested until WordPress checks for updates.
	 *
	 * @return void
	 */
	public function hooks() {
		// WordPress 5.8+ asks the host named in the "Update URI" plugin header through this filter.
		$host = (string) wp_parse_url( UPDATE_URI, PHP_URL_HOST );
		add_filter( 'update_plugins_' . $host, array( $this, 'check' ), 10, 3 );
		add_filter( 'plugins_api', array( $this, 'details' ), 10, 3 );
		add_filter( 'upgrader_pre_download', array( $this, 'download' ), 10, 4 );
		add_action( 'upgrader_process_complete', array( $this, 'forget' ), 10, 0 );
		add_action( 'init', array( $this, 'after_update' ), 20 );
	}

	/**
	 * This plugin's file as WordPress names it ("leadmaker-connector/leadmaker-connector.php").
	 *
	 * @return string
	 */
	public static function basename() {
		return plugin_basename( FILE );
	}

	/**
	 * The public keys releases may be signed with (64 hex characters each).
	 *
	 * On a local or development site (WP_ENVIRONMENT_TYPE), a test key from wp-config.php is
	 * accepted as well, so the update can be tested without the real signing key.
	 *
	 * @return string[]
	 */
	public static function public_keys() {
		$keys = PUBLIC_KEYS;
		if ( defined( 'LEADMAKER_CONNECTOR_TEST_PUBLIC_KEY' ) && in_array( wp_get_environment_type(), array( 'local', 'development' ), true ) ) {
			$keys[] = (string) constant( 'LEADMAKER_CONNECTOR_TEST_PUBLIC_KEY' );
		}
		$valid = array();
		foreach ( $keys as $key ) {
			$key = strtolower( trim( (string) $key ) );
			if ( 1 === preg_match( '/^[0-9a-f]{64}$/', $key ) ) {
				$valid[] = $key;
			}
		}
		return $valid;
	}

	/**
	 * Where a release is downloaded from. Built here, never taken from an answer.
	 *
	 * @param string $version Version.
	 * @return string
	 */
	public static function package_url( $version ) {
		return api_base() . '/api/wp/plugin/download?version=' . rawurlencode( $version );
	}

	/**
	 * The string LeadMaker signs for a release.
	 *
	 * @param string $version Version.
	 * @param string $sha384  Hex SHA-384 of the zip.
	 * @return string
	 */
	public static function message( $version, $sha384 ) {
		return self::SLUG . "\n" . $version . "\n" . strtolower( $sha384 );
	}

	/**
	 * The newest release LeadMaker offers, or null (none, unreachable, or no key to trust).
	 *
	 * @param bool $fresh Ask LeadMaker now instead of using the stored answer.
	 * @return array{version:string,sha384:string,signature:string,requires:string,requires_php:string,tested:string,changelog:string,released_at:string}|null
	 */
	public static function release( $fresh = false ) {
		if ( ! self::public_keys() ) {
			return null;
		}
		if ( ! $fresh ) {
			$cached = get_site_transient( self::TRANSIENT );
			if ( is_array( $cached ) && isset( $cached['for'] ) && VERSION === $cached['for'] ) {
				return isset( $cached['release'] ) && is_array( $cached['release'] ) ? $cached['release'] : null;
			}
		}

		$url      = add_query_arg(
			array(
				'version' => rawurlencode( VERSION ),
				'channel' => 'stable',
				'wp'      => rawurlencode( get_bloginfo( 'version' ) ),
				'php'     => rawurlencode( PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION ),
			),
			api_base() . '/api/wp/plugin/info'
		);
		$response = wp_remote_get(
			$url,
			array(
				'timeout'    => 8,
				'headers'    => array( 'Accept' => 'application/json' ),
				// Not WordPress's default, which carries this site's address.
				'user-agent' => 'LeadMaker-Connector/' . VERSION,
			)
		);

		$body = is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response )
			? null
			: json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( ! is_array( $body ) || empty( $body['ok'] ) ) {
			// Unreachable: stay quiet and ask again later.
			set_site_transient(
				self::TRANSIENT,
				array(
					'for'     => VERSION,
					'release' => null,
				),
				self::CACHE_FAILED
			);
			return null;
		}

		$release = self::clean( isset( $body['release'] ) ? $body['release'] : null );
		set_site_transient(
			self::TRANSIENT,
			array(
				'for'     => VERSION,
				'release' => $release,
			),
			self::CACHE_OK
		);
		return $release;
	}

	/**
	 * Check an answer's shape. Anything unexpected means "no release".
	 *
	 * @param mixed $raw The "release" part of LeadMaker's answer.
	 * @return array|null
	 */
	private static function clean( $raw ) {
		if ( ! is_array( $raw ) ) {
			return null;
		}
		$text = static function ( $key, $max ) use ( $raw ) {
			return isset( $raw[ $key ] ) && is_string( $raw[ $key ] ) ? substr( $raw[ $key ], 0, $max ) : '';
		};

		$version   = $text( 'version', 20 );
		$sha384    = strtolower( $text( 'sha384', 96 ) );
		$signature = strtolower( $text( 'signature', 128 ) );
		if ( 1 !== preg_match( '/^[0-9]+\.[0-9]+\.[0-9]+$/', $version )
			|| 1 !== preg_match( '/^[0-9a-f]{96}$/', $sha384 )
			|| 1 !== preg_match( '/^[0-9a-f]{128}$/', $signature ) ) {
			return null;
		}
		$number = static function ( $value ) {
			return 1 === preg_match( '/^[0-9]+(\.[0-9]+){0,2}$/', $value ) ? $value : '';
		};
		return array(
			'version'      => $version,
			'sha384'       => $sha384,
			'signature'    => $signature,
			'requires'     => $number( $text( 'requires', 10 ) ),
			'requires_php' => $number( $text( 'requires_php', 10 ) ),
			'tested'       => $number( $text( 'tested', 10 ) ),
			'changelog'    => sanitize_textarea_field( $text( 'changelog', 5000 ) ),
			'released_at'  => sanitize_text_field( $text( 'released_at', 40 ) ),
		);
	}

	/**
	 * Tell WordPress about a newer version (the "update_plugins_{host}" filter).
	 *
	 * @param array|false $update      Update data from other filters.
	 * @param array       $plugin_data Plugin headers.
	 * @param string      $plugin_file Plugin file.
	 * @return array|false
	 */
	public function check( $update, $plugin_data, $plugin_file ) {
		unset( $plugin_data );
		if ( self::basename() !== $plugin_file ) {
			return $update;
		}
		$release = self::release();
		if ( null === $release ) {
			return $update;
		}
		// WordPress compares the version with the installed one and shows the update if newer.
		return array(
			'id'           => UPDATE_URI,
			'slug'         => self::SLUG,
			'version'      => $release['version'],
			'url'          => 'https://shockwave.leadmaker.agency/connector',
			'package'      => self::package_url( $release['version'] ),
			'tested'       => $release['tested'],
			'requires'     => $release['requires'],
			'requires_php' => $release['requires_php'],
			'icons'        => array( 'svg' => asset_url( 'assets/icon.svg' ) ),
		);
	}

	/**
	 * The "View details" window on the Plugins and Updates screens.
	 *
	 * @param false|object|array $result Result so far.
	 * @param string             $action API action.
	 * @param object             $args   Arguments.
	 * @return false|object|array
	 */
	public function details( $result, $action, $args ) {
		if ( 'plugin_information' !== $action || ! is_object( $args ) || empty( $args->slug ) || self::SLUG !== $args->slug ) {
			return $result;
		}
		$release = self::release();
		$version = $release ? $release['version'] : VERSION;

		$changelog = '';
		if ( $release && '' !== $release['changelog'] ) {
			$changelog = '<h4>' . esc_html( $release['version'] ) . '</h4>' . wpautop( esc_html( $release['changelog'] ) );
		}
		return (object) array(
			'name'          => 'LeadMaker Connector',
			'slug'          => self::SLUG,
			'version'       => $version,
			'author'        => '<a href="https://leadmaker.agency">LeadMaker</a>',
			'homepage'      => 'https://shockwave.leadmaker.agency/connector',
			'requires'      => $release && '' !== $release['requires'] ? $release['requires'] : MIN_WP,
			'requires_php'  => $release && '' !== $release['requires_php'] ? $release['requires_php'] : MIN_PHP,
			'tested'        => $release ? $release['tested'] : '',
			'last_updated'  => $release ? $release['released_at'] : '',
			'download_link' => $release ? self::package_url( $release['version'] ) : '',
			'sections'      => array(
				'description' => '<p>' . esc_html__( 'Connects this site to LeadMaker so your SEO team can update page titles, meta descriptions and publish articles. You stay in control: every change is logged and you can disconnect at any time.', 'leadmaker-connector' ) . '</p>'
					. '<p>' . esc_html__( 'Updates come from LeadMaker and are checked against LeadMaker’s signature before they are installed.', 'leadmaker-connector' ) . '</p>',
				'changelog'   => '' !== $changelog ? $changelog : '<p>' . esc_html__( 'You have the latest version.', 'leadmaker-connector' ) . '</p>',
			),
		);
	}

	/**
	 * Download and verify our own update package, instead of letting WordPress fetch it
	 * unchecked (the "upgrader_pre_download" filter). Other plugins' downloads pass through.
	 *
	 * @param bool|\WP_Error|string $reply      False to let WordPress download; a path or an error to stop.
	 * @param string                $package    Package URL.
	 * @param object                $upgrader   The upgrader.
	 * @param array                 $hook_extra What is being updated.
	 * @return bool|\WP_Error|string The verified file, an error, or $reply for other plugins.
	 */
	public function download( $reply, $package, $upgrader, $hook_extra = array() ) {
		unset( $upgrader );
		$is_ours = is_array( $hook_extra ) && isset( $hook_extra['plugin'] ) && self::basename() === $hook_extra['plugin'];
		$from_us = is_string( $package ) && 0 === strpos( $package, api_base() . '/api/wp/plugin/download' );
		if ( ! $is_ours && ! $from_us ) {
			return $reply;
		}

		// Always against a fresh answer: the stored one may be hours old.
		$release = self::release( true );
		if ( null === $release ) {
			return new \WP_Error( 'lmc_update_unavailable', __( 'Couldn’t reach LeadMaker to check this update. Nothing was changed. Please try again later.', 'leadmaker-connector' ) );
		}
		if ( ! version_compare( $release['version'], VERSION, '>' ) ) {
			return new \WP_Error( 'lmc_update_unavailable', __( 'LeadMaker Connector is already up to date.', 'leadmaker-connector' ) );
		}

		if ( ! function_exists( 'wp_tempnam' ) ) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
		}
		$file = wp_tempnam( self::SLUG . '-' . $release['version'] . '.zip' );
		if ( ! $file ) {
			return new \WP_Error( 'lmc_update_unavailable', __( 'Couldn’t create a temporary file for the update.', 'leadmaker-connector' ) );
		}
		$response = wp_remote_get(
			self::package_url( $release['version'] ),
			array(
				'timeout'    => 120,
				'stream'     => true,
				'filename'   => $file,
				'user-agent' => 'LeadMaker-Connector/' . VERSION,
			)
		);
		if ( is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			wp_delete_file( $file );
			return new \WP_Error( 'lmc_update_unavailable', __( 'Couldn’t download the update from LeadMaker. Nothing was changed. Please try again later.', 'leadmaker-connector' ) );
		}

		$verified = self::verify_file( $file, $release['version'], $release['sha384'], $release['signature'] );
		if ( is_wp_error( $verified ) ) {
			wp_delete_file( $file );
			Log::add(
				'security',
				'update.refused',
				/* translators: %s: version number. */
				sprintf( __( 'Refused update %s: it isn’t a genuine LeadMaker release', 'leadmaker-connector' ), $release['version'] )
			);
			Connection::send_event(
				'update_signature_failed',
				array(
					'version' => $release['version'],
					'reason'  => $verified->get_error_code(),
				)
			);
			return new \WP_Error( 'lmc_bad_signature', __( 'The update was refused: the file isn’t a genuine LeadMaker release. Nothing was changed.', 'leadmaker-connector' ) );
		}
		return $file;
	}

	/**
	 * Whether a downloaded package is the release LeadMaker signed.
	 *
	 * @param string        $file      Path of the zip.
	 * @param string        $version   Version it claims to be.
	 * @param string        $sha384    Hex SHA-384 LeadMaker published.
	 * @param string        $signature Hex Ed25519 signature.
	 * @param string[]|null $keys      Public keys (tests); the built-in ones when null.
	 * @return true|\WP_Error Codes: lmc_bad_hash, lmc_bad_signature, lmc_no_sodium.
	 */
	public static function verify_file( $file, $version, $sha384, $signature, $keys = null ) {
		$actual = is_readable( $file ) ? hash_file( 'sha384', $file ) : false;
		if ( ! is_string( $actual ) || ! hash_equals( strtolower( (string) $sha384 ), $actual ) ) {
			return new \WP_Error( 'lmc_bad_hash', 'The file is not the one LeadMaker published.' );
		}
		// WordPress loads sodium_compat when PHP has no sodium extension.
		if ( ! function_exists( 'sodium_crypto_sign_verify_detached' ) ) {
			return new \WP_Error( 'lmc_no_sodium', 'This server can’t check signatures.' );
		}
		$signature = strtolower( (string) $signature );
		if ( 1 !== preg_match( '/^[0-9a-f]{128}$/', $signature ) || 1 !== preg_match( '/^[0-9]+\.[0-9]+\.[0-9]+$/', (string) $version ) ) {
			return new \WP_Error( 'lmc_bad_signature', 'The signature is malformed.' );
		}
		$message = self::message( $version, $actual );
		foreach ( null === $keys ? self::public_keys() : $keys as $key ) {
			if ( 1 !== preg_match( '/^[0-9a-f]{64}$/', (string) $key ) ) {
				continue;
			}
			try {
				if ( sodium_crypto_sign_verify_detached( (string) hex2bin( $signature ), $message, (string) hex2bin( $key ) ) ) {
					return true;
				}
			} catch ( \Throwable $e ) {
				unset( $e );
			}
		}
		return new \WP_Error( 'lmc_bad_signature', 'The signature doesn’t match.' );
	}

	/**
	 * Forget the stored answer after any update run, so the next check is fresh.
	 *
	 * @return void
	 */
	public function forget() {
		delete_site_transient( self::TRANSIENT );
	}

	/**
	 * The first request after this plugin was updated: tell LeadMaker the new version, so the
	 * team sees it without waiting for the daily check.
	 *
	 * @return void
	 */
	public function after_update() {
		$seen = get_option( Settings::OPTION_VERSION, '' );
		if ( VERSION === $seen ) {
			return;
		}
		update_option( Settings::OPTION_VERSION, VERSION, true );
		delete_site_transient( self::TRANSIENT );
		// Empty on a new install: there is no update to report.
		if ( ! is_string( $seen ) || '' === $seen ) {
			return;
		}
		Log::add(
			'admin',
			'update',
			/* translators: 1: old version, 2: new version. */
			sprintf( __( 'Updated the plugin from %1$s to %2$s', 'leadmaker-connector' ), sanitize_text_field( $seen ), VERSION )
		);
		if ( Settings::is_connected() ) {
			Connection::send_event( 'updated', Environment::summary() );
		}
	}
}
