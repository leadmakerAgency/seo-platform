<?php
/**
 * What every SEO plugin adapter does: read and write one post's SEO fields.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

defined( 'ABSPATH' ) || exit;

/**
 * An SEO plugin's storage for the fields LeadMaker edits.
 */
interface Adapter {

	/**
	 * The SEO plugin: 'yoast', 'rankmath', 'aioseo', 'seopress', 'tsf' or 'none'.
	 *
	 * @return string
	 */
	public function slug();

	/**
	 * The fields this SEO plugin has, from title, description, focus_keyword, canonical, noindex.
	 *
	 * @return string[]
	 */
	public function supports();

	/**
	 * The post's fields, normalised (see Seo_Reader::read()).
	 *
	 * @param int $post_id Post ID.
	 * @return array
	 */
	public function get( $post_id );

	/**
	 * Write the given fields only. An empty string clears a field, so the SEO plugin's own
	 * template applies again. Values are already checked by Seo_Ops.
	 *
	 * @param int   $post_id Post ID.
	 * @param array $fields  Field => value (strings, noindex a bool).
	 * @return true|\WP_Error
	 */
	public function set( $post_id, $fields );
}
