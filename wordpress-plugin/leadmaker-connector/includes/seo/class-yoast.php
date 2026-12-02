<?php
/**
 * Yoast SEO: post meta, then the post's indexable is rebuilt so the page shows the change.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

defined( 'ABSPATH' ) || exit;

/**
 * Yoast SEO adapter.
 */
final class Yoast extends Meta_Adapter {

	/**
	 * Slug.
	 *
	 * @return string
	 */
	public function slug() {
		return 'yoast';
	}

	/**
	 * Yoast renders pages from its indexables table, not from post meta. Its meta watcher
	 * rebuilds the indexable at the end of the request; rebuilding here makes it immediate.
	 *
	 * @param int $post_id Post ID.
	 * @return void
	 */
	protected function after_write( $post_id ) {
		// No leading backslash: these are also the keys of Yoast's service container.
		$builder    = 'Yoast\WP\SEO\Builders\Indexable_Builder';
		$repository = 'Yoast\WP\SEO\Repositories\Indexable_Repository';
		if ( ! function_exists( 'YoastSEO' ) || ! class_exists( $builder ) || ! class_exists( $repository ) ) {
			return;
		}
		try {
			$yoast    = \YoastSEO();
			$existing = $yoast->classes->get( $repository )->find_by_id_and_type( $post_id, 'post', false );
			$yoast->classes->get( $builder )->build_for_id_and_type( $post_id, 'post', $existing ? $existing : false );
		} catch ( \Throwable $e ) {
			// Yoast's own watcher still rebuilds it when this request ends.
			unset( $e );
		}
	}
}
