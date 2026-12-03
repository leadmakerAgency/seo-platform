<?php
/**
 * An SEO plugin LeadMaker recognises but can't edit (Slim SEO, SmartCrawl…): nothing is read
 * or written, so its own settings stay as they are.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

use LeadMaker\Connector\Seo_Reader;

defined( 'ABSPATH' ) || exit;

/**
 * Adapter for SEO plugins without support.
 */
final class Unsupported implements Adapter {

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'other';
	}

	/**
	 * No fields.
	 *
	 * @return string[]
	 */
	public function supports() {
		return array();
	}

	/**
	 * Nothing is read.
	 *
	 * @param int $post_id Post ID.
	 * @return array
	 */
	public function get( $post_id ) {
		return Seo_Reader::read( $post_id, 'other' );
	}

	/**
	 * Nothing is written.
	 *
	 * @param int   $post_id Post ID.
	 * @param array $fields  Field => value.
	 * @return \WP_Error
	 */
	public function set( $post_id, $fields ) {
		unset( $post_id, $fields );
		return new \WP_Error( 'unsupported', 'LeadMaker can’t edit the SEO plugin on this site.', array( 'status' => 422 ) );
	}
}
