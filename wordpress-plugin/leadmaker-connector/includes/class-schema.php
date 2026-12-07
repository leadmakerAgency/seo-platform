<?php
/**
 * LocalBusiness structured data (schema.get / schema.set / schema.clear).
 *
 * LeadMaker builds the JSON-LD from the business profile it keeps for the client and sends it
 * here. It is stored in the lmc_schema option (decoded and encoded again, at most 20 KB) and
 * printed in <head> on the home page, or on every page. Nothing is printed while the site owner
 * has "Business details as structured data" switched off.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Stores and prints the schema.
 */
final class Schema {

	const OPTION = 'lmc_schema';

	/**
	 * Largest JSON accepted, in bytes.
	 */
	const MAX_BYTES = 20480;

	/**
	 * Register the output.
	 *
	 * @return void
	 */
	public function hooks() {
		add_action( 'wp_head', array( $this, 'output' ), 30 );
	}

	/**
	 * The stored schema, or null.
	 *
	 * @return array{data:array,where:string,updated_at:int}|null
	 */
	public static function stored() {
		$value = get_option( self::OPTION, null );
		if ( ! is_array( $value ) || empty( $value['json'] ) || ! is_string( $value['json'] ) ) {
			return null;
		}
		$data = json_decode( $value['json'], true );
		if ( ! is_array( $data ) ) {
			return null;
		}
		return array(
			'data'       => $data,
			'where'      => isset( $value['where'] ) && 'all' === $value['where'] ? 'all' : 'front',
			'updated_at' => isset( $value['updated_at'] ) ? (int) $value['updated_at'] : 0,
		);
	}

	/**
	 * What the site holds now.
	 *
	 * @return array
	 */
	public static function get_item() {
		$stored = self::stored();
		return array(
			'schema'     => $stored ? $stored['data'] : null,
			'where'      => $stored ? $stored['where'] : null,
			'updated_at' => $stored && $stored['updated_at'] ? gmdate( 'c', $stored['updated_at'] ) : null,
			'printing'   => $stored && Settings::scope_enabled( 'schema.write' ),
		);
	}

	/**
	 * Store the schema.
	 *
	 * @param array $args json (object or JSON text), where ("front" or "all").
	 * @return array|\WP_Error
	 */
	public static function set( $args ) {
		$data = isset( $args['json'] ) ? $args['json'] : null;
		if ( is_string( $data ) ) {
			$data = strlen( $data ) <= self::MAX_BYTES ? json_decode( $data, true ) : null;
		}
		if ( ! is_array( $data ) || ! $data || array_keys( $data ) === range( 0, count( $data ) - 1 ) ) {
			return self::invalid( 'The schema must be a JSON-LD object.' );
		}
		$context = isset( $data['@context'] ) && is_string( $data['@context'] ) ? $data['@context'] : '';
		if ( 1 !== preg_match( '#^https?://schema\.org/?$#', $context ) || empty( $data['@type'] ) ) {
			return self::invalid( 'The schema needs a schema.org @context and an @type.' );
		}
		$json = wp_json_encode( $data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		if ( ! is_string( $json ) || strlen( $json ) > self::MAX_BYTES ) {
			return self::invalid( 'The schema is larger than 20 KB.' );
		}
		$where  = isset( $args['where'] ) && 'all' === $args['where'] ? 'all' : 'front';
		$before = self::stored();

		update_option(
			self::OPTION,
			array(
				'json'       => $json,
				'where'      => $where,
				'updated_at' => time(),
			),
			true
		);
		$purged = Cache::purge_all();
		Log::add(
			'leadmaker',
			'schema.set',
			'all' === $where
				? __( 'Updated the business structured data (every page)', 'leadmaker-connector' )
				: __( 'Updated the business structured data (home page)', 'leadmaker-connector' ),
			'',
			0,
			$before ? $before['data'] : null,
			$data
		);
		return array(
			'where'    => $where,
			'bytes'    => strlen( $json ),
			'previous' => $before ? $before['data'] : null,
			'printing' => Settings::scope_enabled( 'schema.write' ),
			'purged'   => $purged,
		);
	}

	/**
	 * Remove the schema.
	 *
	 * @return array
	 */
	public static function clear() {
		$before = self::stored();
		if ( ! $before ) {
			return array(
				'cleared'  => false,
				'previous' => null,
			);
		}
		update_option( self::OPTION, array(), true ); // Kept, empty: a missing option costs a query per page.
		$purged = Cache::purge_all();
		Log::add( 'leadmaker', 'schema.clear', __( 'Removed the business structured data', 'leadmaker-connector' ), '', 0, $before['data'], null );
		return array(
			'cleared'  => true,
			'previous' => $before['data'],
			'purged'   => $purged,
		);
	}

	/**
	 * The <script> tag for the current page, or "".
	 *
	 * @return string
	 */
	public static function tag() {
		$stored = self::stored();
		if ( ! $stored || ! Settings::scope_enabled( 'schema.write' ) ) {
			return '';
		}
		if ( 'front' === $stored['where'] && ! is_front_page() ) {
			return '';
		}
		// JSON_HEX_TAG turns < and > into < and >, so the text can't end the script.
		$json = wp_json_encode( $stored['data'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP );
		return is_string( $json ) ? '<script type="application/ld+json" class="lmc-schema">' . $json . "</script>\n" : '';
	}

	/**
	 * Print the schema in <head>.
	 *
	 * @return void
	 */
	public function output() {
		if ( is_admin() || is_feed() || is_404() ) {
			return;
		}
		// Encoded with JSON_HEX_TAG / JSON_HEX_AMP in tag(); HTML escaping would break the JSON.
		echo self::tag(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	}

	/**
	 * A 400 error.
	 *
	 * @param string $message Message.
	 * @return \WP_Error
	 */
	private static function invalid( $message ) {
		return new \WP_Error( 'invalid', $message, array( 'status' => 400 ) );
	}
}
