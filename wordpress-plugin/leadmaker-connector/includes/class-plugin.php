<?php
/**
 * Plugin loader: hooks, activation and deactivation.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * The plugin's entry point (a single instance).
 */
final class Plugin {

	/**
	 * The instance.
	 *
	 * @var Plugin|null
	 */
	private static $instance = null;

	/**
	 * The admin screen.
	 *
	 * @var Admin|null
	 */
	public $admin = null;

	/**
	 * The signed RPC endpoint.
	 *
	 * @var Router|null
	 */
	public $router = null;

	/**
	 * Get (and on first call, start) the plugin.
	 *
	 * @return Plugin
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
			self::$instance->hooks();
		}
		return self::$instance;
	}

	/**
	 * Register hooks. Nothing here calls out to the network.
	 *
	 * @return void
	 */
	private function hooks() {
		$this->router = new Router();
		$this->router->hooks();
		( new Native_Seo() )->hooks();
		( new Redirects() )->hooks();
		( new Schema() )->hooks();
		( new Updater() )->hooks();

		add_action( 'init', array( $this, 'load_textdomain' ) );
		add_action( 'plugins_loaded', array( Log::class, 'maybe_upgrade' ) );
		add_action( 'admin_init', array( $this, 'privacy_policy_content' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( FILE ), array( $this, 'action_links' ) );

		if ( is_admin() ) {
			$this->admin = new Admin();
			$this->admin->hooks();
		}
	}

	/**
	 * Load translations.
	 *
	 * @return void
	 */
	public function load_textdomain() {
		load_plugin_textdomain( 'leadmaker-connector', false, dirname( plugin_basename( FILE ) ) . '/languages' );
	}

	/**
	 * Activation: create tables and the site key. Supports network activation.
	 *
	 * @param bool $network_wide Whether activated for the whole network.
	 * @return void
	 */
	public static function activate( $network_wide = false ) {
		if ( is_multisite() && $network_wide ) {
			$site_ids = get_sites(
				array(
					'fields' => 'ids',
					'number' => 0,
				)
			);
			foreach ( $site_ids as $site_id ) {
				switch_to_blog( (int) $site_id );
				self::activate_site();
				restore_current_blog();
			}
			return;
		}
		self::activate_site();
		// Switched back on while still connected: LeadMaker re-checks the site.
		if ( Settings::is_connected() ) {
			Connection::send_event( 'activated', Environment::summary() );
		}
	}

	/**
	 * Set up one site.
	 *
	 * @return void
	 */
	private static function activate_site() {
		Log::install();
		Settings::site_key();
		if ( false === get_option( Settings::OPTION_SETTINGS ) ) {
			add_option( Settings::OPTION_SETTINGS, Settings::defaults(), '', true );
		}
	}

	/**
	 * Deactivation keeps tables, settings and the connection (uninstall removes them), and tells
	 * LeadMaker the plugin was switched off so the team sees it straight away.
	 *
	 * @return void
	 */
	public static function deactivate() {
		if ( Settings::is_connected() ) {
			Connection::send_event( 'deactivated' );
		}
		do_action( 'leadmaker_connector_deactivated' );
	}

	/**
	 * Add "Settings" next to Deactivate on the Plugins screen.
	 *
	 * @param string[] $links Existing links.
	 * @return string[]
	 */
	public function action_links( $links ) {
		array_unshift(
			$links,
			sprintf( '<a href="%s">%s</a>', esc_url( admin_page_url() ), esc_html__( 'Settings', 'leadmaker-connector' ) )
		);
		return $links;
	}

	/**
	 * Suggested text for the site's privacy policy.
	 *
	 * @return void
	 */
	public function privacy_policy_content() {
		if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
			return;
		}
		$content = '<p>' . esc_html__( 'This site uses the LeadMaker Connector so our SEO agency can update page titles, meta descriptions and publish articles. When connected, the plugin shares post and page content and SEO settings with LeadMaker. It does not share visitor data, user accounts or passwords. The plugin also asks LeadMaker whether a newer version of itself exists, sending only its version and the WordPress and PHP versions.', 'leadmaker-connector' ) . '</p>';
		wp_add_privacy_policy_content( 'LeadMaker Connector', wp_kses_post( wpautop( $content, false ) ) );
	}
}
