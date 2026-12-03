<?php
/**
 * SEO title, meta description, canonical and noindex for sites without an SEO plugin.
 * Prints the values LeadMaker stored (_lmc_* post meta) only when no SEO plugin is active and
 * the site owner left "Print SEO tags" on. With an SEO plugin, that plugin prints its own.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Front-end output of the native SEO fields.
 */
final class Native_Seo {

	/**
	 * Register on the front end once the query is known.
	 *
	 * @return void
	 */
	public function hooks() {
		add_action( 'wp', array( $this, 'register' ) );
	}

	/**
	 * Whether we print tags on this site.
	 *
	 * @return bool
	 */
	public static function active() {
		$settings = Settings::get();
		return 'none' === Environment::seo_plugin()['slug'] && ! empty( $settings['native_seo'] );
	}

	/**
	 * Add the filters for a singular page that has values.
	 *
	 * @return void
	 */
	public function register() {
		if ( is_admin() || ! self::active() ) {
			return;
		}
		add_filter( 'pre_get_document_title', array( $this, 'title' ), 20 );
		// Older themes print the title with wp_title() instead of supporting "title-tag".
		if ( ! current_theme_supports( 'title-tag' ) ) {
			add_filter( 'wp_title', array( $this, 'title' ), 20 );
		}
		add_action( 'wp_head', array( $this, 'description' ), 1 );
		add_filter( 'get_canonical_url', array( $this, 'canonical' ), 10, 2 );
		add_filter( 'wp_robots', array( $this, 'robots' ) );
	}

	/**
	 * The page being viewed, when it's a single post or page (or the page set as the posts page).
	 *
	 * @return int
	 */
	private static function post_id() {
		if ( is_singular() ) {
			return (int) get_queried_object_id();
		}
		if ( is_home() && ! is_front_page() ) {
			return (int) get_option( 'page_for_posts' );
		}
		return 0;
	}

	/**
	 * A stored value.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $key     Meta key.
	 * @return string
	 */
	private static function meta( $post_id, $key ) {
		$value = $post_id ? get_post_meta( $post_id, $key, true ) : '';
		return is_scalar( $value ) ? trim( (string) $value ) : '';
	}

	/**
	 * The document title.
	 *
	 * @param string $title Title from other filters.
	 * @return string
	 */
	public function title( $title ) {
		$value = self::meta( self::post_id(), '_lmc_seo_title' );
		// _wp_render_title_tag() prints this as is.
		return '' !== $value ? esc_html( $value ) : $title;
	}

	/**
	 * The meta description.
	 *
	 * @return void
	 */
	public function description() {
		$value = self::meta( self::post_id(), '_lmc_seo_description' );
		if ( '' !== $value ) {
			printf( '<meta name="description" content="%s" />' . "\n", esc_attr( $value ) );
		}
	}

	/**
	 * The canonical address (printed by WordPress's rel_canonical()).
	 *
	 * @param string   $url  Default canonical.
	 * @param \WP_Post $post Post.
	 * @return string
	 */
	public function canonical( $url, $post ) {
		$value = $post ? self::meta( $post->ID, '_lmc_canonical' ) : '';
		return '' !== $value ? $value : $url;
	}

	/**
	 * Noindex in WordPress's robots meta tag.
	 *
	 * @param array $robots Directives.
	 * @return array
	 */
	public function robots( $robots ) {
		if ( '1' === self::meta( self::post_id(), '_lmc_noindex' ) ) {
			$robots['noindex'] = true;
			$robots['follow']  = true;
			unset( $robots['index'] );
		}
		return $robots;
	}
}
