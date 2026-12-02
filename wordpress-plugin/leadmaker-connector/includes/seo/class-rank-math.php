<?php
/**
 * Rank Math: post meta. Robots are an array (index/noindex, nofollow, noarchive…); only the
 * index part changes.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

defined( 'ABSPATH' ) || exit;

/**
 * Rank Math adapter.
 */
final class Rank_Math extends Meta_Adapter {

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'rankmath';
	}

	/**
	 * Rank Math has a robots array instead of a noindex key.
	 *
	 * @param string $field Field.
	 * @return string|null
	 */
	protected function key( $field ) {
		return 'noindex' === $field ? 'rank_math_robots' : parent::key( $field );
	}

	/**
	 * Add or remove noindex, keeping the other robots values. With nothing left, the post goes
	 * back to the site's defaults.
	 *
	 * @param int  $post_id Post ID.
	 * @param bool $on      Noindex.
	 * @return void
	 */
	protected function set_noindex( $post_id, $on ) {
		$robots = get_post_meta( $post_id, 'rank_math_robots', true );
		$robots = is_array( $robots ) ? array_values( array_filter( $robots, 'is_string' ) ) : array();
		$robots = array_values( array_diff( $robots, array( 'index', 'noindex' ) ) );
		if ( $on ) {
			$robots[] = 'noindex';
		} elseif ( $robots ) {
			$robots[] = 'index';
		}
		if ( empty( $robots ) ) {
			delete_post_meta( $post_id, 'rank_math_robots' );
		} else {
			update_post_meta( $post_id, 'rank_math_robots', array_values( array_unique( $robots ) ) );
		}
	}

	/**
	 * Rank Math keeps several keywords, comma-separated; the first is the focus keyword.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $value   Keyword.
	 * @return void
	 */
	protected function set_focus( $post_id, $value ) {
		$this->set_first_keyword( $post_id, $value );
	}
}
