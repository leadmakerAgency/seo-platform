<?php
/**
 * The signed RPC endpoint LeadMaker calls, reachable three ways:
 *   /wp-json/lmc/v1/rpc, /?rest_route=/lmc/v1/rpc (both the REST API), and
 *   admin-ajax.php?action=lmc_rpc (when a security plugin switches the REST API off).
 *
 * There is no WordPress login on these requests: they come from LeadMaker's server. Each one
 * must carry a valid HMAC signature made with this site's secret, a fresh timestamp and an
 * unused nonce. Only the operations listed in ops() run, each behind its scope, as the
 * administrator who approved the connection.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Receives, checks and dispatches operations.
 */
final class Router {

	/**
	 * Register the REST route and the admin-ajax fallback.
	 *
	 * @return void
	 */
	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'register_route' ) );
		add_action( 'wp_ajax_lmc_rpc', array( $this, 'ajax' ) );
		add_action( 'wp_ajax_nopriv_lmc_rpc', array( $this, 'ajax' ) );
	}

	/**
	 * Register POST /lmc/v1/rpc.
	 *
	 * @return void
	 */
	public function register_route() {
		register_rest_route(
			'lmc/v1',
			'/rpc',
			array(
				'methods'             => 'POST',
				'callback'            => array( $this, 'rest' ),
				// Not a logged-in user: the request is authenticated by its signature, in handle().
				'permission_callback' => '__return_true',
			)
		);
	}

	/**
	 * REST transport.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response
	 */
	public function rest( $request ) {
		$result = self::handle(
			array(
				'connection' => (string) $request->get_header( 'x_lmc_connection' ),
				'timestamp'  => (string) $request->get_header( 'x_lmc_timestamp' ),
				'nonce'      => (string) $request->get_header( 'x_lmc_nonce' ),
				'signature'  => (string) $request->get_header( 'x_lmc_signature' ),
			),
			(string) $request->get_body()
		);

		$response = new \WP_REST_Response( $result['body'], $result['status'] );
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * The admin-ajax transport.
	 *
	 * @return void
	 */
	public function ajax() {
		$header = static function ( $name ) {
			$key = 'HTTP_X_LMC_' . strtoupper( $name );
			return isset( $_SERVER[ $key ] ) ? sanitize_text_field( wp_unslash( $_SERVER[ $key ] ) ) : '';
		};
		$body   = (string) file_get_contents( 'php://input', false, null, 0, Signature::MAX_BODY + 1 );
		$result = self::handle(
			array(
				'connection' => $header( 'connection' ),
				'timestamp'  => $header( 'timestamp' ),
				'nonce'      => $header( 'nonce' ),
				'signature'  => $header( 'signature' ),
			),
			$body
		);
		nocache_headers();
		wp_send_json( $result['body'], $result['status'] );
	}

	/**
	 * The operations LeadMaker may run. Nothing else is reachable.
	 *
	 * @return array<string,array{scope:string|null,run:callable}>
	 */
	public static function ops() {
		return array(
			'ping'                  => array(
				'scope' => null,
				'run'   => array( Environment::class, 'summary' ),
			),
			'connection.disconnect' => array(
				'scope' => null,
				'run'   => static function () {
					Connection::disconnect( 'leadmaker' );
					return array( 'disconnected' => true );
				},
			),
			'site.info'             => array(
				'scope' => 'content.read',
				'run'   => array( Site_Ops::class, 'info' ),
			),
			'content.list'          => array(
				'scope' => 'content.read',
				'run'   => array( Content_Ops::class, 'list_items' ),
			),
			'content.get'           => array(
				'scope' => 'content.read',
				'run'   => array( Content_Ops::class, 'get_item' ),
			),
			'seo.get'               => array(
				'scope' => 'content.read',
				'run'   => array( Seo_Ops::class, 'get_item' ),
			),
			'seo.update'            => array(
				'scope' => 'seo.write',
				'run'   => array( Seo_Ops::class, 'update' ),
			),
			'terms.list'            => array(
				'scope' => 'content.read',
				'run'   => array( Post_Ops::class, 'terms_list' ),
			),
			'media.sideload'        => array(
				'scope' => 'posts.write',
				'run'   => array( Post_Ops::class, 'media_sideload' ),
			),
			'post.publish'          => array(
				'scope' => 'posts.write',
				'run'   => array( Post_Ops::class, 'publish' ),
			),
			'post.update'           => array(
				'scope' => 'posts.write',
				'run'   => static function ( $args ) {
					return empty( $args['id'] )
						? new \WP_Error( 'invalid', 'The post ID is missing.', array( 'status' => 400 ) )
						: Post_Ops::publish( $args );
				},
			),
			'post.unpublish'        => array(
				'scope' => 'posts.write',
				'run'   => array( Post_Ops::class, 'unpublish' ),
			),
			'post.delete'           => array(
				'scope' => 'posts.write',
				'run'   => array( Post_Ops::class, 'trash' ),
			),
			'redirects.list'        => array(
				'scope' => 'content.read',
				'run'   => array( Redirects::class, 'list_items' ),
			),
			'redirects.create'      => array(
				'scope' => 'redirects.write',
				'run'   => array( Redirects::class, 'create' ),
			),
			'redirects.delete'      => array(
				'scope' => 'redirects.write',
				'run'   => array( Redirects::class, 'delete' ),
			),
			'schema.get'            => array(
				'scope' => 'content.read',
				'run'   => array( Schema::class, 'get_item' ),
			),
			'schema.set'            => array(
				'scope' => 'schema.write',
				'run'   => array( Schema::class, 'set' ),
			),
			'schema.clear'          => array(
				'scope' => 'schema.write',
				'run'   => array( Schema::class, 'clear' ),
			),
		);
	}

	/**
	 * Check and run one request. Shared by both transports (and the tests).
	 *
	 * @param array<string,string> $headers connection, timestamp, nonce, signature.
	 * @param string               $body    Raw JSON body.
	 * @return array{status:int,body:array}
	 */
	public static function handle( $headers, $body ) {
		if ( strlen( $body ) > Signature::MAX_BODY ) {
			return self::error( 413, 'invalid', 'The request is too large.' );
		}
		$verified = Signature::verify( $headers, $body );
		if ( is_wp_error( $verified ) ) {
			if ( 'bad_signature' === $verified->get_error_code() ) {
				self::log_bad_signature();
			}
			$verify_data = $verified->get_error_data();
			return self::error( 401, $verified->get_error_code(), $verified->get_error_message(), is_array( $verify_data ) && isset( $verify_data['details'] ) ? $verify_data['details'] : null );
		}

		$request = json_decode( $body, true );
		$op      = is_array( $request ) && isset( $request['op'] ) && is_string( $request['op'] ) ? $request['op'] : '';
		$args    = is_array( $request ) && isset( $request['args'] ) && is_array( $request['args'] ) ? $request['args'] : array();
		$ops     = self::ops();
		if ( ! isset( $ops[ $op ] ) ) {
			return self::error( 404, 'unknown_op', 'This plugin version doesn’t know that operation.' );
		}
		$scope = $ops[ $op ]['scope'];
		if ( null !== $scope && ! Settings::scope_enabled( $scope ) ) {
			return self::error( 403, 'scope_disabled', 'The site owner switched this off.' );
		}

		// Run as the administrator who approved the connection, so WordPress's own checks apply.
		$connection = Settings::connection();
		$user       = $connection ? get_user_by( 'id', $connection['user_id'] ) : false;
		if ( ! $user ) {
			return self::error( 403, 'forbidden', 'The user who approved the connection no longer exists.' );
		}
		$previous = get_current_user_id();
		wp_set_current_user( $user->ID );

		// Anything other plugins print while the operation runs (PHP notices, stray HTML) would
		// corrupt the JSON answer, so it is caught and dropped.
		$level = ob_get_level();
		ob_start();
		try {
			$data = call_user_func( $ops[ $op ]['run'], $args );
		} catch ( \Throwable $e ) {
			$data = new \WP_Error( 'internal', 'The operation failed on the site.', array( 'status' => 500 ) );
		}
		while ( ob_get_level() > $level ) {
			ob_end_clean();
		}
		wp_set_current_user( $previous );

		if ( is_wp_error( $data ) ) {
			$error_data = $data->get_error_data();
			$status     = is_array( $error_data ) && isset( $error_data['status'] ) ? (int) $error_data['status'] : 400;
			$details    = is_array( $error_data ) && isset( $error_data['details'] ) ? $error_data['details'] : null;
			return self::error( $status, $data->get_error_code(), $data->get_error_message(), $details );
		}
		return array(
			'status' => 200,
			'body'   => array(
				'ok'             => true,
				'data'           => $data,
				'plugin_version' => VERSION,
			),
		);
	}

	/**
	 * An error answer.
	 *
	 * @param int        $status  HTTP status.
	 * @param string     $code    Stable error code.
	 * @param string     $message Short message (no secrets).
	 * @param array|null $details Data for LeadMaker (a conflict's current values).
	 * @return array{status:int,body:array}
	 */
	private static function error( $status, $code, $message, $details = null ) {
		$error = array(
			'code'    => $code,
			'message' => $message,
		);
		if ( null !== $details ) {
			$error['details'] = $details;
		}
		return array(
			'status' => $status,
			'body'   => array(
				'ok'             => false,
				'error'          => $error,
				'plugin_version' => VERSION,
			),
		);
	}

	/**
	 * Note a refused signature in the activity log, at most once an hour.
	 *
	 * @return void
	 */
	private static function log_bad_signature() {
		if ( false !== get_transient( 'lmc_sigfail_logged' ) ) {
			return;
		}
		set_transient( 'lmc_sigfail_logged', 1, HOUR_IN_SECONDS );
		Log::add( 'security', 'security.bad_signature', __( 'Refused a request with an invalid signature', 'leadmaker-connector' ) );
	}
}
