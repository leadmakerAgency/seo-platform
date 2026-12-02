<?php
/**
 * The SEO Framework: post meta (the _genesis_* keys it shares with Genesis). No focus keyword.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

defined( 'ABSPATH' ) || exit;

/**
 * The SEO Framework adapter.
 */
final class Tsf extends Meta_Adapter {

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'tsf';
	}

	/**
	 * TSF adds " - Site name" after a custom title unless told not to. LeadMaker's title is the
	 * whole title (its length checks count every character), so the suffix goes while a custom
	 * title is set and comes back with the default title.
	 *
	 * @param int   $post_id Post ID.
	 * @param array $fields  Field => value.
	 * @return true
	 */
	public function set( $post_id, $fields ) {
		if ( array_key_exists( 'title', $fields ) ) {
			$this->write( $post_id, '_tsf_title_no_blogname', '' === $fields['title'] ? '' : '1' );
		}
		return parent::set( $post_id, $fields );
	}
}
