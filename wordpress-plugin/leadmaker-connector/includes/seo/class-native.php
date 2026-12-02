<?php
/**
 * No SEO plugin: our own post meta (_lmc_*), printed by Native_Seo.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

defined( 'ABSPATH' ) || exit;

/**
 * Adapter for sites without an SEO plugin.
 */
final class Native extends Meta_Adapter {

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'none';
	}
}
