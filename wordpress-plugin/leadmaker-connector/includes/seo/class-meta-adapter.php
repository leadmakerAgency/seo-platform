<?php
/**
 * Shared code for SEO plugins that keep their fields in post meta.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector\SEO;

use LeadMaker\Connector\Seo_Reader;

defined( 'ABSPATH' ) || exit;

/**
 * Reads through Seo_Reader and writes the plugin's meta keys (Seo_Reader::META).
 */
abstract class Meta_Adapter implements Adapter {

	/**
	 * The meta key for a field, or null when the plugin has none.
	 *
	 * @param string $field Field name.
	 * @return string|null
	 */
	protected function key( $field ) {
		$keys = Seo_Reader::META[ $this->slug() ];
		$name = 'focus_keyword' === $field ? 'focus' : $field;
		return isset( $keys[ $name ] ) ? $keys[ $name ] : null;
	}

	/**
	 * The fields the plugin stores.
	 *
	 * @return string[]
	 */
	public function supports() {
		$out = array();
		foreach ( array( 'title', 'description', 'focus_keyword', 'canonical', 'noindex' ) as $field ) {
			if ( null !== $this->key( $field ) ) {
				$out[] = $field;
			}
		}
		return $out;
	}

	/**
	 * The post's fields.
	 *
	 * @param int $post_id Post ID.
	 * @return array
	 */
	public function get( $post_id ) {
		return Seo_Reader::read( $post_id, $this->slug() );
	}

	/**
	 * Write the given fields.
	 *
	 * @param int   $post_id Post ID.
	 * @param array $fields  Field => value.
	 * @return true
	 */
	public function set( $post_id, $fields ) {
		foreach ( $fields as $field => $value ) {
			if ( 'noindex' === $field ) {
				$this->set_noindex( $post_id, (bool) $value );
			} elseif ( 'focus_keyword' === $field ) {
				$this->set_focus( $post_id, (string) $value );
			} else {
				$this->write( $post_id, $this->key( $field ), (string) $value );
			}
		}
		$this->after_write( $post_id );
		return true;
	}

	/**
	 * Store a value, or delete the key for an empty one.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $key     Meta key.
	 * @param string $value   Value.
	 * @return void
	 */
	protected function write( $post_id, $key, $value ) {
		if ( '' === $value ) {
			delete_post_meta( $post_id, $key );
		} else {
			// update_post_meta() unslashes its input.
			update_post_meta( $post_id, $key, wp_slash( $value ) );
		}
	}

	/**
	 * Noindex on ('1') or back to the default (key removed).
	 *
	 * @param int  $post_id Post ID.
	 * @param bool $on      Noindex.
	 * @return void
	 */
	protected function set_noindex( $post_id, $on ) {
		$this->write( $post_id, $this->key( 'noindex' ), $on ? '1' : '' );
	}

	/**
	 * The focus keyword.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $value   Keyword ('' clears).
	 * @return void
	 */
	protected function set_focus( $post_id, $value ) {
		$this->write( $post_id, $this->key( 'focus_keyword' ), $value );
	}

	/**
	 * Replace the first keyword of a comma-separated list (Rank Math, SEOPress), keeping the others.
	 *
	 * @param int    $post_id Post ID.
	 * @param string $value   New first keyword ('' removes it).
	 * @return void
	 */
	protected function set_first_keyword( $post_id, $value ) {
		$key  = $this->key( 'focus_keyword' );
		$old  = get_post_meta( $post_id, $key, true );
		$list = array_values( array_filter( array_map( 'trim', explode( ',', is_scalar( $old ) ? (string) $old : '' ) ), 'strlen' ) );
		array_shift( $list );
		// A comma would split the keyword in two.
		$value = trim( (string) preg_replace( '/\s+/u', ' ', str_replace( ',', ' ', $value ) ) );
		if ( '' !== $value ) {
			array_unshift( $list, $value );
		}
		$this->write( $post_id, $key, implode( ',', $list ) );
	}

	/**
	 * Anything the plugin needs after a write (caches, indexes).
	 *
	 * @param int $post_id Post ID.
	 * @return void
	 */
	protected function after_write( $post_id ) {
		unset( $post_id );
	}
}
