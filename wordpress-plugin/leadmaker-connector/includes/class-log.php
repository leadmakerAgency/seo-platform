<?php
/**
 * Database tables and the activity log.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Creates the plugin's tables and records what LeadMaker (or an admin) changed.
 */
final class Log {

	/**
	 * Bump when the table definitions change; dbDelta runs again on the next load.
	 */
	const DB_VERSION = '2';

	/**
	 * Rows kept in the log.
	 */
	const MAX_ROWS = 1000;

	/**
	 * The log table name.
	 *
	 * @return string
	 */
	public static function table() {
		global $wpdb;
		return $wpdb->prefix . 'lmc_log';
	}

	/**
	 * The redirects table name (redirects LeadMaker adds when the Redirection plugin isn't set up).
	 *
	 * @return string
	 */
	public static function redirects_table() {
		global $wpdb;
		return $wpdb->prefix . 'lmc_redirects';
	}

	/**
	 * Create or upgrade the tables.
	 *
	 * @return void
	 */
	public static function install() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$charset = $wpdb->get_charset_collate();
		$log     = self::table();
		$redir   = self::redirects_table();

		dbDelta(
			"CREATE TABLE {$log} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  at datetime NOT NULL,
  source varchar(20) NOT NULL DEFAULT '',
  op varchar(64) NOT NULL DEFAULT '',
  object_type varchar(32) NOT NULL DEFAULT '',
  object_id bigint(20) unsigned NOT NULL DEFAULT 0,
  summary varchar(255) NOT NULL DEFAULT '',
  before_json longtext NULL,
  after_json longtext NULL,
  PRIMARY KEY  (id),
  KEY at (at)
) {$charset};"
		);

		dbDelta(
			"CREATE TABLE {$redir} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  source_path varchar(255) NOT NULL DEFAULT '',
  target_url text NOT NULL,
  code smallint(3) unsigned NOT NULL DEFAULT 301,
  hits bigint(20) unsigned NOT NULL DEFAULT 0,
  last_hit datetime NULL DEFAULT NULL,
  created_at datetime NOT NULL,
  PRIMARY KEY  (id),
  KEY source_path (source_path(191))
) {$charset};"
		);

		// Read on every request, so autoloaded. The redirect map and the schema exist from the
		// start (empty) and stay autoloaded: WordPress looks up a missing option with a query on
		// every page, and these two are read on every page.
		add_option( Redirects::MAP, array(), '', true );
		add_option( Schema::OPTION, array(), '', true );
		update_option( Settings::OPTION_DB_VERSION, self::DB_VERSION, true );
	}

	/**
	 * Run install() when the stored schema version is behind.
	 *
	 * @return void
	 */
	public static function maybe_upgrade() {
		if ( get_option( Settings::OPTION_DB_VERSION ) !== self::DB_VERSION ) {
			self::install();
		}
	}

	/**
	 * Record a change.
	 *
	 * @param string     $source      'leadmaker', 'admin' or 'security' (refused requests).
	 * @param string     $op          Operation, e.g. "seo.update" or "connect".
	 * @param string     $summary     A short human sentence.
	 * @param string     $object_type e.g. "post"; empty for site-wide events.
	 * @param int        $object_id   Object ID or 0.
	 * @param mixed|null $before      Value before (JSON-encoded).
	 * @param mixed|null $after       Value after (JSON-encoded).
	 * @return void
	 */
	public static function add( $source, $op, $summary, $object_type = '', $object_id = 0, $before = null, $after = null ) {
		global $wpdb;

		$source = in_array( $source, array( 'leadmaker', 'admin', 'security' ), true ) ? $source : 'admin';

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery -- our own table; nothing to cache.
		$wpdb->insert(
			self::table(),
			array(
				'at'          => gmdate( 'Y-m-d H:i:s' ),
				'source'      => $source,
				'op'          => substr( (string) preg_replace( '/[^a-z0-9._-]/', '', strtolower( (string) $op ) ), 0, 64 ),
				'object_type' => substr( sanitize_key( $object_type ), 0, 32 ),
				'object_id'   => absint( $object_id ),
				'summary'     => substr( sanitize_text_field( $summary ), 0, 255 ),
				'before_json' => null === $before ? null : wp_json_encode( $before ),
				'after_json'  => null === $after ? null : wp_json_encode( $after ),
			),
			array( '%s', '%s', '%s', '%s', '%d', '%s', '%s', '%s' )
		);

		self::prune();
	}

	/**
	 * Keep only the newest MAX_ROWS rows.
	 *
	 * @return void
	 */
	private static function prune() {
		global $wpdb;

		// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- our own table; nothing to cache.
		$cutoff = $wpdb->get_var(
			$wpdb->prepare( "SELECT id FROM {$wpdb->prefix}lmc_log ORDER BY id DESC LIMIT 1 OFFSET %d", self::MAX_ROWS )
		);
		if ( null !== $cutoff ) {
			$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->prefix}lmc_log WHERE id <= %d", (int) $cutoff ) );
		}
		// phpcs:enable
	}

	/**
	 * The newest entries.
	 *
	 * @param int $limit How many.
	 * @return array[]
	 */
	public static function recent( $limit = 50 ) {
		global $wpdb;
		$limit = max( 1, min( 200, (int) $limit ) );

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- our own table; always fresh.
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT id, at, source, op, object_type, object_id, summary FROM {$wpdb->prefix}lmc_log ORDER BY id DESC LIMIT %d", $limit ), ARRAY_A );
		return is_array( $rows ) ? $rows : array();
	}
}
