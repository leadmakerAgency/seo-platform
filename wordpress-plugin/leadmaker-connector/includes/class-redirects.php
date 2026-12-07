<?php
/**
 * Redirects LeadMaker adds (redirects.list / redirects.create / redirects.delete).
 *
 * With the Redirection plugin set up on the site, they go into its "LeadMaker" group, so the
 * site owner sees and manages them where they already do. Otherwise they live in our own
 * table ({prefix}lmc_redirects) and template_redirect serves them, from a small option map so
 * a page view costs one option read.
 *
 * Sources are paths on this site ("/old-page"), matched without the query string, ignoring
 * case and a trailing slash. Targets are a path on this site or an https address. 410 means
 * "gone" (no target). Loops and chains longer than 3 are refused.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Redirect storage, checks and the front-end handler.
 */
final class Redirects {

	/**
	 * Redirects kept in our own table.
	 */
	const MAX = 1000;

	/**
	 * Hops allowed when one redirect leads to another.
	 */
	const MAX_CHAIN = 3;

	/**
	 * Option holding source => [id, target, code] for the front-end handler.
	 */
	const MAP = 'lmc_redirect_map';

	/**
	 * The Redirection plugin group we use.
	 */
	const GROUP = 'LeadMaker';

	/**
	 * Codes we create.
	 */
	const CODES = array( 301, 302, 410 );

	/**
	 * Register the front-end handler (before themes and most plugins redirect).
	 *
	 * @return void
	 */
	public function hooks() {
		add_action( 'template_redirect', array( $this, 'maybe_redirect' ), 1 );
	}

	/**
	 * Where redirects are stored: "redirection" when that plugin is active and set up, else "lmc".
	 *
	 * @return string
	 */
	public static function backend() {
		if ( ! class_exists( '\Red_Item' ) || ! class_exists( '\Red_Group' ) ) {
			return 'lmc';
		}
		global $wpdb;
		$table = $wpdb->prefix . 'redirection_items';
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- whether the Redirection plugin finished its setup (only asked by LeadMaker's requests).
		$ready = $table === $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $table ) ) );
		return $ready ? 'redirection' : 'lmc';
	}

	// ---------------------------------------------------------------------------------------
	// Operations
	// ---------------------------------------------------------------------------------------

	/**
	 * The redirects LeadMaker manages on this site.
	 *
	 * @return array
	 */
	public static function list_items() {
		$backend = self::backend();
		return array(
			'backend'   => $backend,
			'redirects' => 'redirection' === $backend ? self::red_rows() : self::lmc_rows(),
			'max'       => self::MAX,
		);
	}

	/**
	 * Add a redirect.
	 *
	 * @param array $args source, target, code (301, 302 or 410), force (redirect a live page).
	 * @return array|\WP_Error
	 */
	public static function create( $args ) {
		$code = isset( $args['code'] ) ? (int) $args['code'] : 301;
		if ( ! in_array( $code, self::CODES, true ) ) {
			return self::invalid( 'The redirect type must be 301, 302 or 410.' );
		}
		$source = self::clean_source( isset( $args['source'] ) ? $args['source'] : '' );
		if ( is_wp_error( $source ) ) {
			return $source;
		}
		$target = self::clean_target( isset( $args['target'] ) ? $args['target'] : '', $code );
		if ( is_wp_error( $target ) ) {
			return $target;
		}

		$backend  = self::backend();
		$existing = 'redirection' === $backend ? self::red_rows() : self::lmc_rows();
		$map      = array();
		foreach ( $existing as $row ) {
			$map[ self::path_key( $row['source'] ) ] = $row;
		}
		if ( isset( $map[ $source ] ) ) {
			return new \WP_Error(
				'exists',
				'There is already a redirect from this address.',
				array(
					'status'  => 409,
					'details' => array( 'id' => $map[ $source ]['id'] ),
				)
			);
		}
		if ( 'redirection' === $backend && self::red_elsewhere( $source ) ) {
			return new \WP_Error( 'exists', 'The Redirection plugin already has a redirect from this address.', array( 'status' => 409 ) );
		}
		$chain = self::check_chain( $source, $target, $map );
		if ( is_wp_error( $chain ) ) {
			return $chain;
		}

		// A page that is live at this address would no longer be reachable.
		$live = url_to_postid( home_url( $source ) );
		if ( $live && empty( $args['force'] ) ) {
			return new \WP_Error(
				'live_page',
				'A live page has this address. Redirecting it hides that page.',
				array(
					'status'  => 409,
					'details' => array(
						'id'    => (int) $live,
						'title' => get_the_title( $live ),
						'url'   => get_permalink( $live ),
					),
				)
			);
		}

		if ( 'redirection' === $backend ) {
			$row = self::red_create( $source, $target, $code );
		} else {
			if ( count( $existing ) >= self::MAX ) {
				return self::invalid( 'The site has the most redirects LeadMaker can keep (1,000). Delete some first.' );
			}
			$row = self::lmc_create( $source, $target, $code );
		}
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$purged = $live ? Cache::purge_post( $live ) : array();
		Log::add(
			'leadmaker',
			'redirects.create',
			410 === $code
				/* translators: %s: an address on the site, like /old-page */
				? sprintf( __( 'Marked %s as gone (410)', 'leadmaker-connector' ), $source )
				/* translators: 1: old address, 2: new address */
				: sprintf( __( 'Added a redirect from %1$s to %2$s', 'leadmaker-connector' ), $source, $target ),
			'redirect',
			$row['id'],
			null,
			$row
		);
		return array(
			'redirect' => $row,
			'backend'  => $backend,
			'purged'   => $purged,
		);
	}

	/**
	 * Delete one of LeadMaker's redirects.
	 *
	 * @param array $args id.
	 * @return array|\WP_Error
	 */
	public static function delete( $args ) {
		$id = isset( $args['id'] ) ? absint( $args['id'] ) : 0;
		if ( ! $id ) {
			return self::invalid( 'The redirect ID is missing.' );
		}
		$backend = self::backend();
		$rows    = 'redirection' === $backend ? self::red_rows() : self::lmc_rows();
		$row     = null;
		foreach ( $rows as $candidate ) {
			if ( $candidate['id'] === $id ) {
				$row = $candidate;
				break;
			}
		}
		if ( ! $row ) {
			return new \WP_Error( 'not_found', 'This redirect is no longer on the site.', array( 'status' => 404 ) );
		}

		if ( 'redirection' === $backend ) {
			$item = \Red_Item::get_by_id( $id );
			if ( ! $item || false === $item->delete() ) {
				return new \WP_Error( 'internal', 'The Redirection plugin couldn’t delete the redirect.', array( 'status' => 500 ) );
			}
		} else {
			global $wpdb;
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- our own table; the map is rebuilt below.
			$wpdb->delete( Log::redirects_table(), array( 'id' => $id ), array( '%d' ) );
			self::rebuild_map();
		}

		Log::add(
			'leadmaker',
			'redirects.delete',
			/* translators: %s: an address on the site, like /old-page */
			sprintf( __( 'Removed the redirect from %s', 'leadmaker-connector' ), $row['source'] ),
			'redirect',
			$id,
			$row,
			null
		);
		return array(
			'deleted'  => true,
			'redirect' => $row,
		);
	}

	// ---------------------------------------------------------------------------------------
	// Checks
	// ---------------------------------------------------------------------------------------

	/**
	 * A path's comparison key: decoded, lower case, no query, no trailing slash.
	 * Empty string when it isn't a usable path.
	 *
	 * @param string $path Path.
	 * @return string
	 */
	public static function path_key( $path ) {
		$path = strtok( (string) $path, '?#' );
		$path = rawurldecode( false === $path ? '' : $path );
		if ( '' === $path || '/' !== $path[0] || 0 === strpos( $path, '//' ) ) {
			return '';
		}
		if ( 1 === preg_match( '/[\x00-\x20\x7f\\\\]/', $path ) ) {
			return '';
		}
		$path = (string) preg_replace( '#/+#', '/', strtolower( $path ) );
		if ( 1 === preg_match( '#(^|/)\.\.?(/|$)#', $path ) ) {
			return '';
		}
		if ( strlen( $path ) > 1 ) {
			$path = rtrim( $path, '/' );
		}
		return strlen( $path ) <= 255 ? $path : '';
	}

	/**
	 * This site's path under the domain ("" or "/blog" for a site in a folder).
	 *
	 * @return string
	 */
	private static function home_path() {
		return rtrim( (string) wp_parse_url( home_url(), PHP_URL_PATH ), '/' );
	}

	/**
	 * A path or address on this site → the path relative to the site, or "" when it's elsewhere.
	 *
	 * @param string $value Path or full address.
	 * @param bool   $absolute_only Only accept a full address.
	 * @return string
	 */
	private static function local_path( $value, $absolute_only = false ) {
		$value = trim( (string) $value );
		if ( 1 === preg_match( '#^https?://#i', $value ) ) {
			$host = strtolower( (string) wp_parse_url( $value, PHP_URL_HOST ) );
			if ( '' === $host || strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ) !== $host ) {
				return '';
			}
			$path  = (string) wp_parse_url( $value, PHP_URL_PATH );
			$path  = '' === $path ? '/' : $path;
			$query = (string) wp_parse_url( $value, PHP_URL_QUERY );
			$home  = self::home_path();
			if ( '' !== $home ) {
				if ( 0 !== stripos( $path . '/', $home . '/' ) ) {
					return '';
				}
				$path = '/' . ltrim( (string) substr( $path, strlen( $home ) ), '/' );
			}
			return '' === $query ? $path : $path . '?' . $query;
		}
		return $absolute_only ? '' : $value;
	}

	/**
	 * The source key, or an error.
	 *
	 * @param mixed $raw Path like "/old-page" (or a full address on this site).
	 * @return string|\WP_Error
	 */
	public static function clean_source( $raw ) {
		$key = is_string( $raw ) ? self::path_key( self::local_path( $raw ) ) : '';
		if ( '' === $key ) {
			return self::invalid( 'The old address must be a path on this site, like /old-page.' );
		}
		if ( '/' === $key ) {
			return self::invalid( 'The home page can’t be redirected.' );
		}
		if ( 1 === preg_match( '#^/(wp-admin|wp-includes|wp-content|wp-json|wp-login\.php|xmlrpc\.php|wp-cron\.php)(/|$)#', $key ) ) {
			return self::invalid( 'WordPress’s own addresses can’t be redirected.' );
		}
		return $key;
	}

	/**
	 * The target to store: a path on this site ("/new-page") or a full https address; "" for 410.
	 *
	 * @param mixed $raw  Target.
	 * @param int   $code Redirect code.
	 * @return string|\WP_Error
	 */
	public static function clean_target( $raw, $code ) {
		if ( 410 === $code ) {
			return '';
		}
		$raw = is_string( $raw ) ? trim( $raw ) : '';
		if ( '' === $raw || strlen( $raw ) > 2000 || 1 === preg_match( '/[\x00-\x20\x7f]/', $raw ) ) {
			return self::invalid( 'Enter where the old address should go: a path on this site or an https address.' );
		}
		$local = self::local_path( $raw, true );
		if ( '' !== $local ) {
			$raw = $local;
		}
		if ( '/' === $raw[0] ) {
			if ( 0 === strpos( $raw, '//' ) || '' === self::path_key( $raw ) || '' === esc_url_raw( home_url( $raw ) ) ) {
				return self::invalid( 'The new address isn’t a valid path.' );
			}
			return $raw;
		}
		$url    = esc_url_raw( $raw, array( 'https' ) );
		$host   = (string) wp_parse_url( $url, PHP_URL_HOST );
		$scheme = (string) wp_parse_url( $url, PHP_URL_SCHEME );
		if ( '' === $url || 'https' !== $scheme || 1 !== preg_match( '/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i', $host ) ) {
			return self::invalid( 'The new address must be a path on this site or an https address.' );
		}
		return $url;
	}

	/**
	 * The key of a target on this site, or null for another site (and for 410).
	 *
	 * @param string $target Stored target.
	 * @return string|null
	 */
	private static function target_key( $target ) {
		if ( '' === $target ) {
			return null;
		}
		$local = '/' === $target[0] ? $target : self::local_path( $target, true );
		$key   = '' === $local ? '' : self::path_key( $local );
		return '' === $key ? null : $key;
	}

	/**
	 * Refuse loops and chains longer than MAX_CHAIN.
	 *
	 * @param string $source Source key.
	 * @param string $target Target.
	 * @param array  $map    Existing redirects by source key.
	 * @return true|\WP_Error
	 */
	public static function check_chain( $source, $target, $map ) {
		$next = self::target_key( $target );
		$seen = array( $source => true );
		$hops = 1;
		while ( null !== $next ) {
			if ( isset( $seen[ $next ] ) ) {
				return self::invalid( 'This redirect would send visitors in a loop.', 'loop' );
			}
			if ( ! isset( $map[ $next ] ) ) {
				break;
			}
			$seen[ $next ] = true;
			++$hops;
			if ( $hops > self::MAX_CHAIN ) {
				return self::invalid( 'This would make a chain of more than 3 redirects. Point it at the final address instead.', 'chain' );
			}
			$next = self::target_key( $map[ $next ]['target'] );
		}
		return true;
	}

	// ---------------------------------------------------------------------------------------
	// Our own table
	// ---------------------------------------------------------------------------------------

	/**
	 * Our redirects, newest first.
	 *
	 * @return array[]
	 */
	private static function lmc_rows() {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- our own table; always fresh.
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT id, source_path, target_url, code, hits, last_hit, created_at FROM {$wpdb->prefix}lmc_redirects ORDER BY id DESC LIMIT %d", self::MAX ), ARRAY_A );
		$out  = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$out[] = array(
				'id'         => (int) $row['id'],
				'source'     => (string) $row['source_path'],
				'target'     => (string) $row['target_url'],
				'code'       => (int) $row['code'],
				'hits'       => (int) $row['hits'],
				'last_hit'   => self::iso( $row['last_hit'] ),
				'created_at' => self::iso( $row['created_at'] ),
			);
		}
		return $out;
	}

	/**
	 * Insert one redirect.
	 *
	 * @param string $source Source key.
	 * @param string $target Target.
	 * @param int    $code   Code.
	 * @return array|\WP_Error
	 */
	private static function lmc_create( $source, $target, $code ) {
		global $wpdb;
		$now = gmdate( 'Y-m-d H:i:s' );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery -- our own table; the map is rebuilt below.
		$ok = $wpdb->insert(
			Log::redirects_table(),
			array(
				'source_path' => $source,
				'target_url'  => $target,
				'code'        => $code,
				'hits'        => 0,
				'created_at'  => $now,
			),
			array( '%s', '%s', '%d', '%d', '%s' )
		);
		if ( ! $ok ) {
			return new \WP_Error( 'internal', 'The redirect couldn’t be saved.', array( 'status' => 500 ) );
		}
		$id = (int) $wpdb->insert_id;
		self::rebuild_map();
		return array(
			'id'         => $id,
			'source'     => $source,
			'target'     => $target,
			'code'       => $code,
			'hits'       => 0,
			'last_hit'   => null,
			'created_at' => self::iso( $now ),
		);
	}

	/**
	 * Store source => [id, target, code] for the front-end handler (autoloaded while small).
	 *
	 * @return void
	 */
	private static function rebuild_map() {
		$map = array();
		foreach ( self::lmc_rows() as $row ) {
			$map[ $row['source'] ] = array( $row['id'], $row['target'], $row['code'] );
		}
		// Deleted and added again so the autoload flag follows the size (WordPress 6.0 doesn't
		// change it on update). Kept even when empty: a missing option costs a query per page.
		delete_option( self::MAP );
		add_option( self::MAP, $map, '', count( $map ) <= 500 );
	}

	// ---------------------------------------------------------------------------------------
	// The Redirection plugin (https://wordpress.org/plugins/redirection/)
	// ---------------------------------------------------------------------------------------

	/**
	 * The ID of Redirection's "LeadMaker" group (made when asked), or 0.
	 *
	 * @param bool $create Create it when missing.
	 * @return int
	 */
	private static function red_group( $create = false ) {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the Redirection plugin's table; always fresh.
		$id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}redirection_groups WHERE name = %s AND module_id = 1 ORDER BY id LIMIT 1", self::GROUP ) );
		if ( $id || ! $create ) {
			return $id;
		}
		$group = \Red_Group::create( self::GROUP, 1 );
		return $group ? (int) $group->get_id() : 0;
	}

	/**
	 * The redirects in our group.
	 *
	 * @return array[]
	 */
	private static function red_rows() {
		global $wpdb;
		$group = self::red_group();
		if ( ! $group ) {
			return array();
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the Redirection plugin's table; always fresh.
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT id, url, action_type, action_code, action_data, last_count, last_access FROM {$wpdb->prefix}redirection_items WHERE group_id = %d ORDER BY id DESC LIMIT %d", $group, self::MAX ), ARRAY_A );
		$out  = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$code  = (int) $row['action_code'];
			$data  = (string) $row['action_data'];
			$out[] = array(
				'id'         => (int) $row['id'],
				'source'     => (string) $row['url'],
				'target'     => 'url' === $row['action_type'] && ! is_serialized( $data ) ? $data : '',
				'code'       => $code,
				'hits'       => (int) $row['last_count'],
				'last_hit'   => 0 === strpos( (string) $row['last_access'], '1970-' ) ? null : self::iso( $row['last_access'] ),
				'created_at' => null,
			);
		}
		return $out;
	}

	/**
	 * Whether any Redirection redirect (in any group) already starts at this path.
	 *
	 * @param string $source Source key.
	 * @return bool
	 */
	private static function red_elsewhere( $source ) {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the Redirection plugin's table; always fresh.
		return (bool) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}redirection_items WHERE match_url = %s OR url = %s OR url = %s LIMIT 1", $source, $source, $source . '/' ) );
	}

	/**
	 * Create a redirect in our Redirection group.
	 *
	 * @param string $source Source key.
	 * @param string $target Target.
	 * @param int    $code   Code.
	 * @return array|\WP_Error
	 */
	private static function red_create( $source, $target, $code ) {
		$group = self::red_group( true );
		if ( ! $group ) {
			return new \WP_Error( 'internal', 'The Redirection plugin couldn’t make the LeadMaker group.', array( 'status' => 500 ) );
		}
		$item = \Red_Item::create(
			array(
				'url'         => $source,
				'match_type'  => 'url',
				'action_type' => 410 === $code ? 'error' : 'url',
				'action_code' => $code,
				'action_data' => array( 'url' => $target ),
				'group_id'    => $group,
				'title'       => __( 'Added by LeadMaker', 'leadmaker-connector' ),
				'regex'       => 0,
				// Like our own redirects: the query string is passed on to the new address.
				'match_data'  => array( 'source' => array( 'flag_query' => 'pass' ) ),
			)
		);
		if ( is_wp_error( $item ) || ! is_object( $item ) ) {
			return new \WP_Error( 'internal', 'The Redirection plugin refused the redirect.', array( 'status' => 500 ) );
		}
		return array(
			'id'         => (int) $item->get_id(),
			'source'     => $source,
			'target'     => $target,
			'code'       => $code,
			'hits'       => 0,
			'last_hit'   => null,
			'created_at' => null,
		);
	}

	// ---------------------------------------------------------------------------------------
	// Front end
	// ---------------------------------------------------------------------------------------

	/**
	 * The redirect for a requested address, from our own table.
	 *
	 * @param string $request_uri The request's path and query.
	 * @return array{id:int,target:string,code:int,query:string}|null
	 */
	public static function find( $request_uri ) {
		$map = get_option( self::MAP, array() );
		if ( ! is_array( $map ) || ! $map ) {
			return null;
		}
		$path = (string) wp_parse_url( (string) $request_uri, PHP_URL_PATH );
		$home = self::home_path();
		if ( '' !== $home ) {
			if ( 0 !== stripos( $path . '/', $home . '/' ) ) {
				return null;
			}
			$path = '/' . ltrim( (string) substr( $path, strlen( $home ) ), '/' );
		}
		$key = self::path_key( $path );
		if ( '' === $key || ! isset( $map[ $key ] ) || ! is_array( $map[ $key ] ) || count( $map[ $key ] ) < 3 ) {
			return null;
		}
		return array(
			'id'     => (int) $map[ $key ][0],
			'target' => (string) $map[ $key ][1],
			'code'   => (int) $map[ $key ][2],
			'query'  => (string) wp_parse_url( (string) $request_uri, PHP_URL_QUERY ),
		);
	}

	/**
	 * The address to send a visitor to, keeping their query string when the target has none.
	 *
	 * @param array $hit A find() result.
	 * @return string
	 */
	public static function destination( $hit ) {
		$url = '/' === $hit['target'][0] ? home_url( $hit['target'] ) : $hit['target'];
		if ( '' !== $hit['query'] && false === strpos( $url, '?' ) ) {
			$url .= '?' . $hit['query'];
		}
		return $url;
	}

	/**
	 * Serve a redirect from our table.
	 *
	 * @return void
	 */
	public function maybe_redirect() {
		if ( ! isset( $_SERVER['REQUEST_URI'] ) ) {
			return;
		}
		$hit = self::find( esc_url_raw( wp_unslash( $_SERVER['REQUEST_URI'] ) ) );
		if ( ! $hit || ! in_array( $hit['code'], self::CODES, true ) ) {
			return;
		}

		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- a hit counter in our own table.
		$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}lmc_redirects SET hits = hits + 1, last_hit = %s WHERE id = %d", gmdate( 'Y-m-d H:i:s' ), $hit['id'] ) );

		if ( 410 === $hit['code'] ) {
			global $wp_query;
			$wp_query->set_404();
			status_header( 410 );
			nocache_headers();
			return;
		}
		// The target was checked when the redirect was added: this site, or an https address.
		// phpcs:ignore WordPress.Security.SafeRedirect.wp_redirect_wp_redirect
		wp_redirect( self::destination( $hit ), $hit['code'], 'LeadMaker Connector' );
		exit;
	}

	// ---------------------------------------------------------------------------------------
	// Helpers
	// ---------------------------------------------------------------------------------------

	/**
	 * A MySQL UTC datetime → ISO 8601, or null.
	 *
	 * @param mixed $value Datetime.
	 * @return string|null
	 */
	private static function iso( $value ) {
		if ( ! is_string( $value ) || '' === $value || 0 === strpos( $value, '0000' ) ) {
			return null;
		}
		$time = strtotime( $value . ' UTC' );
		return false === $time ? null : gmdate( 'c', $time );
	}

	/**
	 * A 400 error.
	 *
	 * @param string $message Message.
	 * @param string $code    Error code.
	 * @return \WP_Error
	 */
	private static function invalid( $message, $code = 'invalid' ) {
		return new \WP_Error( $code, $message, array( 'status' => 400 ) );
	}
}
