<?php
/**
 * All in One SEO: its own aioseo_posts table, written only through its public
 * Post::savePost() (the same call its editor uses), never by SQL. Only versions whose
 * savePost() updates just the fields it is given (5.0+); older ones reset the rest.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

use LeadMaker\Connector\Seo_Reader;

defined( 'ABSPATH' ) || exit;

/**
 * All in One SEO adapter.
 */
final class Aioseo implements Adapter {

	/**
	 * AIOSEO's Post model.
	 */
	const MODEL = '\AIOSEO\Plugin\Common\Models\Post';

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'aioseo';
	}

	/**
	 * Fields.
	 *
	 * @return string[]
	 */
	public function supports() {
		return array( 'title', 'description', 'focus_keyword', 'canonical', 'noindex' );
	}

	/**
	 * The post's fields (read from AIOSEO's table).
	 *
	 * @param int $post_id Post ID.
	 * @return array
	 */
	public function get( $post_id ) {
		return Seo_Reader::read( $post_id, 'aioseo' );
	}

	/**
	 * Write through AIOSEO's model.
	 *
	 * @param int   $post_id Post ID.
	 * @param array $fields  Field => value.
	 * @return true|\WP_Error
	 */
	public function set( $post_id, $fields ) {
		$model = self::MODEL;
		if ( ! class_exists( $model ) || ! method_exists( $model, 'savePost' ) || ! method_exists( $model, 'getPost' ) || ! method_exists( $model, 'applyPatchFields' ) ) {
			return new \WP_Error( 'unsupported', 'This All in One SEO version can’t be updated by LeadMaker. Update All in One SEO.', array( 'status' => 501 ) );
		}

		$data = array();
		foreach ( array(
			'title'       => 'title',
			'description' => 'description',
			'canonical'   => 'canonical_url',
		) as $field => $column ) {
			if ( array_key_exists( $field, $fields ) ) {
				// Null clears the field, so AIOSEO's default format applies.
				$data[ $column ] = '' === $fields[ $field ] ? null : (string) $fields[ $field ];
			}
		}
		// savePost() names the robots columns "default" (use the site defaults) and "noindex".
		if ( array_key_exists( 'noindex', $fields ) ) {
			if ( $fields['noindex'] ) {
				$data['default'] = false;
				$data['noindex'] = true;
			} else {
				$data['noindex'] = false;
			}
		}
		if ( array_key_exists( 'focus_keyword', $fields ) ) {
			$data['keyphrases'] = $this->keyphrases( $model::getPost( $post_id ), (string) $fields['focus_keyword'] );
		}

		$error = $model::savePost( $post_id, $data );
		if ( is_string( $error ) && '' !== $error ) {
			return new \WP_Error( 'internal', 'All in One SEO didn’t save the change.', array( 'status' => 500 ) );
		}
		return true;
	}

	/**
	 * The keyphrases with a new focus keyphrase; additional keyphrases are kept. The old focus
	 * analysis is dropped: AIOSEO recomputes it when the post is next opened.
	 *
	 * @param object $post  AIOSEO post model.
	 * @param string $focus Focus keyphrase.
	 * @return array
	 */
	private function keyphrases( $post, $focus ) {
		$current = isset( $post->keyphrases ) ? $post->keyphrases : null;
		if ( is_string( $current ) ) {
			$current = json_decode( $current, true );
		} elseif ( is_object( $current ) ) {
			$current = json_decode( (string) wp_json_encode( $current ), true );
		}
		$current = is_array( $current ) ? $current : array();

		$current['focus'] = array(
			'keyphrase' => $focus,
			'score'     => 0,
			'analysis'  => array(),
		);
		if ( ! isset( $current['additional'] ) || ! is_array( $current['additional'] ) ) {
			$current['additional'] = array();
		}
		return $current;
	}
}
