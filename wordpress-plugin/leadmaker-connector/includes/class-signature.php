<?php
/**
 * Signed requests between LeadMaker and this site.
 *
 * Canonical string: METHOD \n PATH \n TIMESTAMP \n NONCE \n hex(sha256(body)).
 * Signature: hex(HMAC-SHA256(key = the secret's 64 hex characters, canonical)).
 * The same scheme is in Shockwave's src/lib/wp-connector/sign.ts; tests share vectors.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Signs outgoing events and verifies incoming requests.
 */
final class Signature {

	const RPC_PATH    = '/lmc/v1/rpc';
	const EVENTS_PATH = '/api/wp/events';

	/** Seconds a request's timestamp may differ from this server's clock. */
	const MAX_SKEW = 300;

	/** Seconds a nonce is remembered (longer than twice MAX_SKEW). */
	const NONCE_TTL = 900;

	/** Largest request body accepted, in bytes. */
	const MAX_BODY = 2097152;

	/**
	 * The string that is signed.
	 *
	 * @param string     $method    HTTP method.
	 * @param string     $path      Fixed endpoint path.
	 * @param int|string $timestamp Unix seconds.
	 * @param string     $nonce     32 hex characters.
	 * @param string     $body      Raw body.
	 * @return string
	 */
	public static function canonical( $method, $path, $timestamp, $nonce, $body ) {
		return strtoupper( $method ) . "\n" . $path . "\n" . $timestamp . "\n" . $nonce . "\n" . hash( 'sha256', (string) $body );
	}

	/**
	 * Hex HMAC-SHA256 of a canonical string.
	 *
	 * @param string $secret    64 hex characters.
	 * @param string $canonical Canonical string.
	 * @return string
	 */
	public static function sign( $secret, $canonical ) {
		return hash_hmac( 'sha256', $canonical, $secret );
	}

	/**
	 * Headers for a signed POST from this site to LeadMaker.
	 *
	 * @param string $path Fixed endpoint path.
	 * @param string $body JSON body.
	 * @return array<string,string>|null Null when not connected.
	 */
	public static function headers_for( $path, $body ) {
		$connection = Settings::connection();
		$secret     = Settings::secret();
		if ( null === $connection || '' === $secret ) {
			return null;
		}
		$timestamp = time();
		$nonce     = bin2hex( random_bytes( 16 ) );
		return array(
			'Content-Type'     => 'application/json',
			'X-LMC-Connection' => $connection['connection_id'],
			'X-LMC-Timestamp'  => (string) $timestamp,
			'X-LMC-Nonce'      => $nonce,
			'X-LMC-Signature'  => self::sign( $secret, self::canonical( 'POST', $path, $timestamp, $nonce, $body ) ),
		);
	}

	/**
	 * Check a request from LeadMaker.
	 *
	 * @param array<string,string> $headers connection, timestamp, nonce, signature.
	 * @param string               $body    Raw body.
	 * @param int|null             $now     Unix seconds (tests).
	 * @return true|\WP_Error Codes: not_connected, bad_signature.
	 */
	public static function verify( $headers, $body, $now = null ) {
		$connection = Settings::connection();
		$secret     = Settings::secret();
		if ( null === $connection || 1 !== preg_match( '/^[0-9a-f]{64}$/', $secret ) ) {
			return new \WP_Error( 'not_connected', 'This site is not connected to LeadMaker.' );
		}

		$id        = isset( $headers['connection'] ) ? (string) $headers['connection'] : '';
		$timestamp = isset( $headers['timestamp'] ) ? (string) $headers['timestamp'] : '';
		$nonce     = isset( $headers['nonce'] ) ? strtolower( (string) $headers['nonce'] ) : '';
		$signature = isset( $headers['signature'] ) ? strtolower( (string) $headers['signature'] ) : '';
		$now       = null === $now ? time() : (int) $now;

		$bad = new \WP_Error( 'bad_signature', 'Signature check failed.' );
		if ( ! hash_equals( $connection['connection_id'], $id )
			|| 1 !== preg_match( '/^[0-9]{9,11}$/', $timestamp )
			|| 1 !== preg_match( '/^[0-9a-f]{32}$/', $nonce )
			|| 1 !== preg_match( '/^[0-9a-f]{64}$/', $signature ) ) {
			return $bad;
		}
		if ( abs( $now - (int) $timestamp ) > self::MAX_SKEW ) {
			// This server's clock, so LeadMaker can tell a wrong clock from a wrong secret and
			// sign again with this server's time. Not a secret: every HTTP response carries a date.
			return new \WP_Error( 'bad_signature', 'Signature check failed.', array( 'details' => array( 'time' => $now ) ) );
		}
		$expected = self::sign( $secret, self::canonical( 'POST', self::RPC_PATH, $timestamp, $nonce, $body ) );
		if ( ! hash_equals( $expected, $signature ) ) {
			return $bad;
		}
		// A nonce is accepted once.
		$key = 'lmc_n_' . $nonce;
		if ( false !== get_transient( $key ) ) {
			return $bad;
		}
		set_transient( $key, 1, self::NONCE_TTL );
		return true;
	}
}
