<?php
/**
 * Plugin Name:       LeadMaker Connector
 * Plugin URI:        https://shockwave.leadmaker.agency/connector
 * Description:       Connects this site to LeadMaker so your SEO team can update page titles, meta descriptions and publish articles. You stay in control: every change is logged and you can disconnect at any time.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            LeadMaker
 * Author URI:        https://leadmaker.agency
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       leadmaker-connector
 * Domain Path:       /languages
 * Update URI:        https://shockwave.leadmaker.agency/api/wp/plugin
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

const VERSION = '1.0.0';
const FILE    = __FILE__;
const DIR     = __DIR__ . '/';
const MIN_PHP = '7.4';
const MIN_WP  = '6.0';

/*
 * The LeadMaker API is https://shockwave.leadmaker.agency. A staging site can
 * set LEADMAKER_CONNECTOR_API_BASE in wp-config.php; only https is used (see api_base()).
 */
const DEFAULT_API_BASE = 'https://shockwave.leadmaker.agency';

/*
 * Where WordPress asks for updates: the same address as the "Update URI" header above.
 */
const UPDATE_URI = 'https://shockwave.leadmaker.agency/api/wp/plugin';

/*
 * Ed25519 public keys (hex) of LeadMaker's release signing keys. An update is installed only
 * when its signature matches one of them (includes/class-updater.php). More than one key only
 * while a key is being replaced.
 */
const PUBLIC_KEYS = array(
	'1315f24baacff1ef88f9935bb7bdd69af6d6757dfa772ce59b1ef5151cae84da',
);

/*
 * Refuse to load on an unsupported PHP or WordPress version, with a notice
 * instead of a fatal error.
 */
if ( version_compare( PHP_VERSION, MIN_PHP, '<' ) || version_compare( get_bloginfo( 'version' ), MIN_WP, '<' ) ) {
	add_action(
		'admin_notices',
		static function () {
			if ( ! current_user_can( 'activate_plugins' ) ) {
				return;
			}
			printf(
				'<div class="notice notice-error"><p>%s</p></div>',
				esc_html(
					sprintf(
						/* translators: 1: minimum PHP version, 2: minimum WordPress version. */
						__( 'LeadMaker Connector needs PHP %1$s and WordPress %2$s or newer. Please ask your host to update.', 'leadmaker-connector' ),
						MIN_PHP,
						MIN_WP
					)
				)
			);
		}
	);
	return;
}

require_once DIR . 'includes/functions.php';
require_once DIR . 'includes/class-settings.php';
require_once DIR . 'includes/class-log.php';
require_once DIR . 'includes/class-signature.php';
require_once DIR . 'includes/class-environment.php';
require_once DIR . 'includes/class-connection.php';
require_once DIR . 'includes/class-seo-reader.php';
require_once DIR . 'includes/class-site-ops.php';
require_once DIR . 'includes/class-content-ops.php';
require_once DIR . 'includes/class-cache.php';
require_once DIR . 'includes/seo/interface-adapter.php';
require_once DIR . 'includes/seo/class-meta-adapter.php';
require_once DIR . 'includes/seo/class-yoast.php';
require_once DIR . 'includes/seo/class-rank-math.php';
require_once DIR . 'includes/seo/class-aioseo.php';
require_once DIR . 'includes/seo/class-seopress.php';
require_once DIR . 'includes/seo/class-tsf.php';
require_once DIR . 'includes/seo/class-native.php';
require_once DIR . 'includes/seo/class-unsupported.php';
require_once DIR . 'includes/class-seo-ops.php';
require_once DIR . 'includes/class-native-seo.php';
require_once DIR . 'includes/class-post-ops.php';
require_once DIR . 'includes/class-redirects.php';
require_once DIR . 'includes/class-schema.php';
require_once DIR . 'includes/class-router.php';
require_once DIR . 'includes/class-updater.php';
require_once DIR . 'includes/class-admin.php';
require_once DIR . 'includes/class-plugin.php';

register_activation_hook( FILE, array( Plugin::class, 'activate' ) );
register_deactivation_hook( FILE, array( Plugin::class, 'deactivate' ) );

Plugin::instance();
