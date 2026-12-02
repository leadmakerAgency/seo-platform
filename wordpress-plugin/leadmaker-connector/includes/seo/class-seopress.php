<?php
/**
 * SEOPress: post meta. Noindex is stored as 'yes'.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

defined( 'ABSPATH' ) || exit;

/**
 * SEOPress adapter.
 */
final class Seopress extends Meta_Adapter {

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'seopress';
	}

	/**
	 * Noindex on ('yes') or back to the default.
	 *
	 * @param int  $post_id Post ID.
	 * @param bool $on      Noindex.
	 * @return void
	 */
	protected function set_noindex( $post_id, $on ) {
		$this->write( $post_id, $this->key( 'noindex' ), $on ? 'yes' : '' );
	}

	/**
	 * SEOPress keeps several target keywords, comma-separated; the first is the focus keyword.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $value   Keyword.
	 * @return void
	 */
	protected function set_focus( $post_id, $value ) {
		$this->set_first_keyword( $post_id, $value );
	}
}
