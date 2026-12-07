<?php
/**
 * Connecting to LeadMaker, disconnecting, and events.
 *
 * The plugin's outgoing requests besides the update check (class-updater.php), all to api_base(): the code preview and the
 * connect handshake (when an administrator approves a code), and signed events once connected.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * The connection lifecycle.
 */
final class Connection {

	/**
	 * Who a code belongs to, before the admin approves it. Cached for 5 minutes.
	 *
	 * @param string $code Normalised code.
	 * @return array{ok:bool,client_name?:string,site?:string,message?:string}
	 */
	public static function preview( $code ) {
		$cache_key = 'lmc_preview_' . md5( $code );
		$cached    = get_transient( $cache_key );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		$response = wp_remote_get(
			api_base() . '/api/wp/connect/preview?code=' . rawurlencode( $code ),
			array(
				'timeout' => 10,
				'headers' => array( 'Accept' => 'application/json' ),
			)
		);

		$body = self::json( $response );
		if ( null === $body ) {
			return array(
				'ok'      => false,
				'message' => __( 'Couldn’t reach LeadMaker to check the code. You can still try to approve it.', 'leadmaker-connector' ),
			);
		}
		if ( empty( $body['ok'] ) ) {
			return array(
				'ok'      => false,
				'message' => isset( $body['message'] ) ? sanitize_text_field( (string) $body['message'] ) : __( 'That code isn’t valid.', 'leadmaker-connector' ),
			);
		}
		$result = array(
			'ok'          => true,
			'client_name' => isset( $body['client_name'] ) ? sanitize_text_field( (string) $body['client_name'] ) : '',
			'site'        => isset( $body['site'] ) ? sanitize_text_field( (string) $body['site'] ) : '',
		);
		set_transient( $cache_key, $result, 5 * MINUTE_IN_SECONDS );
		return $result;
	}

	/**
	 * Approve a code: send this site's facts, receive and store the signing secret.
	 *
	 * @param string   $code Normalised code.
	 * @param \WP_User $user The approving administrator.
	 * @return true|\WP_Error
	 */
	public static function connect( $code, $user ) {
		$facts         = Environment::connect_facts( $user );
		$facts['code'] = $code;

		$response = wp_remote_post(
			api_base() . '/api/wp/connect',
			array(
				'timeout' => 20,
				'headers' => array(
					'Content-Type' => 'application/json',
					'Accept'       => 'application/json',
				),
				'body'    => wp_json_encode( $facts ),
			)
		);

		$body = self::json( $response );
		if ( null === $body ) {
			$detail = is_wp_error( $response ) ? $response->get_error_message() : 'HTTP ' . wp_remote_retrieve_response_code( $response );
			return new \WP_Error(
				'unreachable',
				/* translators: %s: technical detail. */
				sprintf( __( 'Couldn’t reach LeadMaker (%s). Check that this server can make outgoing HTTPS requests, then try again.', 'leadmaker-connector' ), $detail )
			);
		}
		if ( empty( $body['ok'] ) ) {
			return new \WP_Error( 'refused', isset( $body['message'] ) ? sanitize_text_field( (string) $body['message'] ) : __( 'LeadMaker refused the code.', 'leadmaker-connector' ) );
		}

		$id     = isset( $body['connection_id'] ) ? (string) $body['connection_id'] : '';
		$secret = isset( $body['secret'] ) ? (string) $body['secret'] : '';
		if ( 1 !== preg_match( '/^[0-9a-f-]{36}$/', $id ) || 1 !== preg_match( '/^[0-9a-f]{64}$/', $secret ) ) {
			return new \WP_Error( 'refused', __( 'LeadMaker sent an unexpected answer. Please try again.', 'leadmaker-connector' ) );
		}

		$client = isset( $body['client_name'] ) ? sanitize_text_field( (string) $body['client_name'] ) : '';
		Settings::save_connection(
			array(
				'connection_id' => $id,
				'client_name'   => $client,
				'connected_at'  => time(),
				'user_id'       => (int) $user->ID,
				'api_base'      => api_base(),
				'media_hosts'   => Settings::clean_hosts( isset( $body['media_hosts'] ) && is_array( $body['media_hosts'] ) ? $body['media_hosts'] : array() ),
			),
			$secret
		);
		delete_transient( 'lmc_preview_' . md5( $code ) );
		Log::add(
			'admin',
			'connect',
			/* translators: 1: client name, 2: user login. */
			sprintf( __( 'Connected to LeadMaker for %1$s (approved by %2$s)', 'leadmaker-connector' ), '' !== $client ? $client : '—', $user->user_login )
		);
		return true;
	}

	/**
	 * Forget the connection here. From the admin page, LeadMaker is told first.
	 *
	 * @param string $source 'admin' (this site) or 'leadmaker' (LeadMaker asked).
	 * @return void
	 */
	public static function disconnect( $source = 'admin' ) {
		if ( ! Settings::is_connected() ) {
			Settings::clear_connection();
			return;
		}
		if ( 'admin' === $source ) {
			self::send_event( 'disconnected' );
		}
		Settings::clear_connection();
		Log::add(
			'leadmaker' === $source ? 'leadmaker' : 'admin',
			'disconnect',
			'leadmaker' === $source ? __( 'LeadMaker disconnected this site', 'leadmaker-connector' ) : __( 'Disconnected from LeadMaker', 'leadmaker-connector' )
		);
	}

	/**
	 * Tell LeadMaker something happened (signed). Quiet when not connected or unreachable.
	 *
	 * @param string $event Event name.
	 * @param array  $data  Extra facts.
	 * @return bool Whether LeadMaker accepted it.
	 */
	public static function send_event( $event, $data = array() ) {
		$body    = wp_json_encode(
			array(
				'event'          => $event,
				// Which site is speaking: LeadMaker ignores events from a copy of this site
				// (a staging clone keeps the same connection until it is connected again).
				'site'           => home_url(),
				'data'           => $data,
				'plugin_version' => VERSION,
			)
		);
		$headers = Signature::headers_for( Signature::EVENTS_PATH, (string) $body );
		if ( null === $headers ) {
			return false;
		}
		$response = wp_remote_post(
			api_base() . Signature::EVENTS_PATH,
			array(
				'timeout' => 5,
				'headers' => $headers,
				'body'    => $body,
			)
		);

		$code = (int) wp_remote_retrieve_response_code( $response );
		return $code >= 200 && $code < 300;
	}

	/**
	 * Decode a JSON response; null on a transport error or non-JSON body.
	 *
	 * @param array|\WP_Error $response From wp_remote_*.
	 * @return array|null
	 */
	private static function json( $response ) {
		if ( is_wp_error( $response ) ) {
			return null;
		}
		$decoded = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		return is_array( $decoded ) ? $decoded : null;
	}
}
