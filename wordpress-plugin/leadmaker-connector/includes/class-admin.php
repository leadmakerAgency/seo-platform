<?php
/**
 * The "LeadMaker" admin page.
 *
 * @package LeadMaker\Connector
 */

namespace LeadMaker\Connector;

defined( 'ABSPATH' ) || exit;

/**
 * Admin menu, page, forms and assets.
 */
final class Admin {

	const SLUG       = 'leadmaker-connector';
	const CAPABILITY = 'manage_options';

	/**
	 * The page's hook suffix (for enqueueing assets only on our page).
	 *
	 * @var string
	 */
	private $hook_suffix = '';

	/**
	 * Register admin hooks.
	 *
	 * @return void
	 */
	public function hooks() {
		add_action( 'admin_menu', array( $this, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'assets' ) );
		add_action( 'admin_post_lmc_connect', array( $this, 'handle_connect' ) );
		add_action( 'admin_post_lmc_disconnect', array( $this, 'handle_disconnect' ) );
		add_action( 'admin_post_lmc_save_settings', array( $this, 'handle_save_settings' ) );
	}

	/**
	 * Add the top-level "LeadMaker" menu.
	 *
	 * @return void
	 */
	public function menu() {
		$this->hook_suffix = (string) add_menu_page(
			__( 'LeadMaker Connector', 'leadmaker-connector' ),
			__( 'LeadMaker', 'leadmaker-connector' ),
			self::CAPABILITY,
			self::SLUG,
			array( $this, 'render' ),
			'dashicons-chart-area',
			81
		);
	}

	/**
	 * Enqueue CSS/JS on our page only.
	 *
	 * @param string $hook_suffix Current admin page.
	 * @return void
	 */
	public function assets( $hook_suffix ) {
		if ( '' === $this->hook_suffix || $hook_suffix !== $this->hook_suffix ) {
			return;
		}
		wp_enqueue_style( 'lmc-admin', asset_url( 'assets/admin.css' ), array(), VERSION );
		wp_enqueue_script( 'lmc-admin', asset_url( 'assets/admin.js' ), array(), VERSION, true );
	}

	/**
	 * Handle the Connect / Approve form: the handshake with LeadMaker.
	 *
	 * @return void
	 */
	public function handle_connect() {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to do that.', 'leadmaker-connector' ), '', array( 'response' => 403 ) );
		}
		check_admin_referer( 'lmc_connect' );

		$raw  = isset( $_POST['lmc_code'] ) ? sanitize_text_field( wp_unslash( $_POST['lmc_code'] ) ) : '';
		$code = normalize_code( $raw );

		if ( '' === $code ) {
			$this->redirect( array( 'lmc_notice' => 'bad_code' ) );
		}

		/**
		 * Fires when an admin approves a connection code, before the handshake.
		 *
		 * @param string $code    The normalised code.
		 * @param int    $user_id The approving user.
		 */
		do_action( 'leadmaker_connector_connect_requested', $code, get_current_user_id() );

		$result = Connection::connect( $code, wp_get_current_user() );
		if ( is_wp_error( $result ) ) {
			// The message can name a site or a technical detail: kept for this user for a minute.
			set_transient( 'lmc_error_' . get_current_user_id(), $result->get_error_message(), MINUTE_IN_SECONDS );
			$this->redirect(
				array(
					'lmc_notice' => 'connect_failed',
					'lmc_code'   => $code,
				)
			);
		}
		$this->redirect( array( 'lmc_notice' => 'connected' ) );
	}

	/**
	 * Handle Disconnect: tell LeadMaker, then forget the secret.
	 *
	 * @return void
	 */
	public function handle_disconnect() {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to do that.', 'leadmaker-connector' ), '', array( 'response' => 403 ) );
		}
		check_admin_referer( 'lmc_disconnect' );
		Connection::disconnect( 'admin' );
		$this->redirect( array( 'lmc_notice' => 'disconnected' ) );
	}

	/**
	 * Save the scope switches.
	 *
	 * @return void
	 */
	public function handle_save_settings() {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to do that.', 'leadmaker-connector' ), '', array( 'response' => 403 ) );
		}
		check_admin_referer( 'lmc_save_settings' );

		$before = Settings::get();
		// Scope names contain dots, so they're matched against the allowlist rather than run through sanitize_key().
		$posted = isset( $_POST['lmc_scopes'] ) && is_array( $_POST['lmc_scopes'] ) ? array_map( 'sanitize_text_field', wp_unslash( $_POST['lmc_scopes'] ) ) : array();
		$posted = array_values( array_intersect( Settings::SCOPES, $posted ) );

		$settings = $before;
		foreach ( Settings::SCOPES as $scope ) {
			$settings['scopes'][ $scope ] = in_array( $scope, $posted, true );
		}
		// The "Print SEO tags" box is only on the form when no SEO plugin is active.
		if ( isset( $_POST['lmc_native_seo_shown'] ) ) {
			$settings['native_seo'] = ! empty( $_POST['lmc_native_seo'] );
		}
		Settings::save( $settings );

		$after = Settings::get();
		if ( $after['native_seo'] !== $before['native_seo'] ) {
			Log::add(
				'admin',
				'settings.native_seo',
				$after['native_seo'] ? __( 'Turned on printing SEO tags', 'leadmaker-connector' ) : __( 'Turned off printing SEO tags', 'leadmaker-connector' )
			);
		}
		if ( $after['scopes'] !== $before['scopes'] ) {
			Log::add( 'admin', 'settings.scopes', __( 'Changed what LeadMaker can do', 'leadmaker-connector' ), '', 0, $before['scopes'], $after['scopes'] );
			do_action( 'leadmaker_connector_scopes_changed', $after['scopes'], $before['scopes'] );
			Connection::send_event( 'scopes_changed', array( 'scopes' => Environment::enabled_scopes() ) );
		}

		$this->redirect( array( 'lmc_notice' => 'saved' ) );
	}

	/**
	 * Redirect back to our page and stop.
	 *
	 * @param array $args Query arguments.
	 * @return void
	 */
	private function redirect( $args ) {
		wp_safe_redirect( admin_page_url( $args ) );
		exit;
	}

	/**
	 * Plain-language descriptions of each scope.
	 *
	 * @return array<string,array{0:string,1:string}>
	 */
	private function scope_labels() {
		return array(
			'content.read'    => array(
				__( 'Read your pages and posts', 'leadmaker-connector' ),
				__( 'Titles, addresses, text and SEO settings, so we can check them for problems. Nothing is changed.', 'leadmaker-connector' ),
			),
			'seo.write'       => array(
				__( 'Update SEO titles and meta descriptions', 'leadmaker-connector' ),
				__( 'Works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework, or on its own.', 'leadmaker-connector' ),
			),
			'posts.write'     => array(
				__( 'Publish blog articles', 'leadmaker-connector' ),
				__( 'Create and update blog posts with their images, categories and SEO settings. Pages are never changed.', 'leadmaker-connector' ),
			),
			'redirects.write' => array(
				__( 'Manage redirects', 'leadmaker-connector' ),
				__( 'Send visitors from old addresses to new ones, so links keep working. With the Redirection plugin, they show in its “LeadMaker” group.', 'leadmaker-connector' ),
			),
			'schema.write'    => array(
				__( 'Add business details for search engines', 'leadmaker-connector' ),
				__( 'Your business name, address and opening hours as structured data (LocalBusiness schema). Switching this off also removes it from your pages.', 'leadmaker-connector' ),
			),
		);
	}

	/**
	 * The notice to show after a form, from ?lmc_notice=.
	 *
	 * @return array{0:string,1:string}|null Type and message.
	 */
	private function notice() {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display of a fixed message key.
		$key = isset( $_GET['lmc_notice'] ) ? sanitize_key( wp_unslash( $_GET['lmc_notice'] ) ) : '';
		switch ( $key ) {
			case 'bad_code':
				return array( 'error', __( 'That code doesn’t look right. It looks like LMC-XXXX-XXXX. Please copy it again from LeadMaker.', 'leadmaker-connector' ) );
			case 'connect_failed':
				$message = get_transient( 'lmc_error_' . get_current_user_id() );
				delete_transient( 'lmc_error_' . get_current_user_id() );
				return array( 'error', is_string( $message ) && '' !== $message ? $message : __( 'The site wasn’t connected. Please try again.', 'leadmaker-connector' ) );
			case 'disconnected':
				return array( 'success', __( 'This site is disconnected from LeadMaker. LeadMaker can no longer read or change anything here.', 'leadmaker-connector' ) );
			case 'connected':
				return array( 'success', __( 'This site is now connected to LeadMaker.', 'leadmaker-connector' ) );
			case 'saved':
				return array( 'success', __( 'Settings saved.', 'leadmaker-connector' ) );
		}
		return null;
	}

	/**
	 * Render the page.
	 *
	 * @return void
	 */
	public function render() {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to access this page.', 'leadmaker-connector' ), '', array( 'response' => 403 ) );
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- prefills the form only; the form itself is nonce-checked.
		$incoming   = isset( $_GET['lmc_code'] ) ? normalize_code( sanitize_text_field( wp_unslash( $_GET['lmc_code'] ) ) ) : '';
		$connection = Settings::connection();
		$connected  = is_connected();
		$settings   = Settings::get();
		$notice     = $this->notice();
		?>
		<div class="wrap lmc-wrap">
			<h1 class="lmc-title">
				<img src="<?php echo esc_url( asset_url( 'assets/icon.svg' ) ); ?>" alt="" width="32" height="32" />
				<?php esc_html_e( 'LeadMaker Connector', 'leadmaker-connector' ); ?>
			</h1>

			<?php if ( $notice ) : ?>
				<div class="notice notice-<?php echo esc_attr( $notice[0] ); ?> is-dismissible"><p><?php echo esc_html( $notice[1] ); ?></p></div>
			<?php endif; ?>

			<div class="lmc-grid">
				<section class="lmc-card lmc-connect" aria-labelledby="lmc-connect-title">
					<?php if ( $connected && $connection ) : ?>
						<h2 id="lmc-connect-title"><?php esc_html_e( 'Connected', 'leadmaker-connector' ); ?></h2>
						<p class="lmc-status lmc-status--ok">
							<?php
							echo esc_html(
								sprintf(
									/* translators: %s: client name. */
									__( 'This site is connected to LeadMaker for %s.', 'leadmaker-connector' ),
									'' !== $connection['client_name'] ? $connection['client_name'] : __( 'your business', 'leadmaker-connector' )
								)
							);
							?>
						</p>
						<?php $approver = $connection['user_id'] ? get_user_by( 'id', $connection['user_id'] ) : false; ?>
						<p class="lmc-muted">
							<?php
							echo esc_html(
								sprintf(
									/* translators: 1: date, 2: user login. */
									__( 'Since %1$s, approved by %2$s. LeadMaker works as that user, so WordPress’s own permissions and revisions apply.', 'leadmaker-connector' ),
									wp_date( get_option( 'date_format' ), $connection['connected_at'] ),
									$approver ? $approver->user_login : __( 'a deleted user', 'leadmaker-connector' )
								)
							);
							?>
						</p>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" data-lmc-confirm="<?php esc_attr_e( 'Disconnect from LeadMaker? Your SEO team will no longer be able to update this site until you connect again.', 'leadmaker-connector' ); ?>">
							<input type="hidden" name="action" value="lmc_disconnect" />
							<?php wp_nonce_field( 'lmc_disconnect' ); ?>
							<?php submit_button( __( 'Disconnect', 'leadmaker-connector' ), 'secondary', 'submit', false ); ?>
						</form>
					<?php else : ?>
						<?php $preview = $incoming ? Connection::preview( $incoming ) : null; ?>
						<h2 id="lmc-connect-title">
							<?php echo $incoming ? esc_html__( 'Approve the connection', 'leadmaker-connector' ) : esc_html__( 'Connect to LeadMaker', 'leadmaker-connector' ); ?>
						</h2>
						<?php if ( $preview && $preview['ok'] ) : ?>
							<p class="lmc-preview">
								<?php
								printf(
									/* translators: %s: client name (bold). */
									esc_html__( 'Connect this site to LeadMaker for %s?', 'leadmaker-connector' ),
									'<strong>' . esc_html( '' !== $preview['client_name'] ? $preview['client_name'] : __( 'your business', 'leadmaker-connector' ) ) . '</strong>'
								);
								?>
							</p>
						<?php elseif ( $preview ) : ?>
							<div class="notice notice-warning inline"><p><?php echo esc_html( $preview['message'] ); ?></p></div>
						<?php endif; ?>
						<p>
							<?php
							echo $incoming
								? esc_html__( 'Check the code below matches the one LeadMaker showed you, then click Approve. LeadMaker never gets your password.', 'leadmaker-connector' )
								: esc_html__( 'Paste the connection code from your LeadMaker onboarding page or from your account manager.', 'leadmaker-connector' );
							?>
						</p>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="lmc-connect-form">
							<input type="hidden" name="action" value="lmc_connect" />
							<?php wp_nonce_field( 'lmc_connect' ); ?>
							<label for="lmc-code" class="lmc-label"><?php esc_html_e( 'Connection code', 'leadmaker-connector' ); ?></label>
							<div class="lmc-row">
								<input type="text" id="lmc-code" name="lmc_code" class="regular-text lmc-code" value="<?php echo esc_attr( $incoming ); ?>" placeholder="LMC-XXXX-XXXX" autocomplete="off" spellcheck="false" maxlength="20" required />
								<?php submit_button( $incoming ? __( 'Approve', 'leadmaker-connector' ) : __( 'Connect', 'leadmaker-connector' ), 'primary', 'submit', false ); ?>
							</div>
							<p class="description"><?php esc_html_e( 'Codes are valid for 30 minutes. Ask for a new one if yours has expired.', 'leadmaker-connector' ); ?></p>
						</form>
					<?php endif; ?>
				</section>

				<section class="lmc-card" aria-labelledby="lmc-scopes-title">
					<h2 id="lmc-scopes-title"><?php esc_html_e( 'What LeadMaker can do', 'leadmaker-connector' ); ?></h2>
					<p><?php esc_html_e( 'Switch off anything you don’t want. Every change LeadMaker makes is listed in the activity log below.', 'leadmaker-connector' ); ?></p>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
						<input type="hidden" name="action" value="lmc_save_settings" />
						<?php wp_nonce_field( 'lmc_save_settings' ); ?>
						<ul class="lmc-scopes">
							<?php foreach ( $this->scope_labels() as $scope => $label ) : ?>
								<li>
									<label>
										<input type="checkbox" name="lmc_scopes[]" value="<?php echo esc_attr( $scope ); ?>" <?php checked( ! empty( $settings['scopes'][ $scope ] ) ); ?> />
										<span>
											<strong><?php echo esc_html( $label[0] ); ?></strong>
											<span class="lmc-muted"><?php echo esc_html( $label[1] ); ?></span>
										</span>
									</label>
								</li>
							<?php endforeach; ?>
						</ul>
						<?php if ( 'none' === Environment::seo_plugin()['slug'] ) : ?>
							<input type="hidden" name="lmc_native_seo_shown" value="1" />
							<p>
								<label>
									<input type="checkbox" name="lmc_native_seo" value="1" <?php checked( ! empty( $settings['native_seo'] ) ); ?> />
									<span>
										<strong><?php esc_html_e( 'Print SEO tags', 'leadmaker-connector' ); ?></strong>
										<span class="lmc-muted"><?php esc_html_e( 'This site has no SEO plugin, so the plugin adds the page titles and meta descriptions LeadMaker sets to your pages. Turns off by itself when you install an SEO plugin.', 'leadmaker-connector' ); ?></span>
									</span>
								</label>
							</p>
						<?php endif; ?>
						<?php submit_button( __( 'Save changes', 'leadmaker-connector' ), 'secondary', 'submit', false ); ?>
					</form>
				</section>

				<section class="lmc-card" aria-labelledby="lmc-privacy-title">
					<h2 id="lmc-privacy-title"><?php esc_html_e( 'Privacy', 'leadmaker-connector' ); ?></h2>
					<p><?php esc_html_e( 'LeadMaker never sees your password. The plugin only shares your pages, posts and SEO settings, never visitor data or user accounts. Nothing about your site is sent until you connect (before that, the plugin only checks LeadMaker for new versions of itself), and you can disconnect at any time.', 'leadmaker-connector' ); ?></p>
					<p><a href="https://shockwave.leadmaker.agency/connector" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'How the LeadMaker Connector works', 'leadmaker-connector' ); ?></a></p>
				</section>
			</div>

			<section class="lmc-card lmc-log" aria-labelledby="lmc-log-title">
				<h2 id="lmc-log-title"><?php esc_html_e( 'Activity log', 'leadmaker-connector' ); ?></h2>
				<?php $this->render_log(); ?>
			</section>
		</div>
		<?php
	}

	/**
	 * Who did something, for the activity log.
	 *
	 * @param string $source Stored source.
	 * @return string
	 */
	private function source_label( $source ) {
		if ( 'leadmaker' === $source ) {
			return __( 'LeadMaker', 'leadmaker-connector' );
		}
		if ( 'security' === $source ) {
			return __( 'Security check', 'leadmaker-connector' );
		}
		return __( 'Site admin', 'leadmaker-connector' );
	}

	/**
	 * The activity log table.
	 *
	 * @return void
	 */
	private function render_log() {
		$rows = Log::recent( 50 );
		if ( empty( $rows ) ) {
			echo '<p class="lmc-muted">' . esc_html__( 'No activity yet.', 'leadmaker-connector' ) . '</p>';
			return;
		}
		$format = get_option( 'date_format' ) . ' ' . get_option( 'time_format' );
		?>
		<table class="widefat striped">
			<thead>
				<tr>
					<th scope="col"><?php esc_html_e( 'When', 'leadmaker-connector' ); ?></th>
					<th scope="col"><?php esc_html_e( 'Who', 'leadmaker-connector' ); ?></th>
					<th scope="col"><?php esc_html_e( 'What', 'leadmaker-connector' ); ?></th>
				</tr>
			</thead>
			<tbody>
				<?php foreach ( $rows as $row ) : ?>
					<tr>
						<td><?php echo esc_html( get_date_from_gmt( $row['at'], $format ) ); ?></td>
						<td><?php echo esc_html( $this->source_label( $row['source'] ) ); ?></td>
						<td>
							<?php echo esc_html( $row['summary'] ); ?>
							<?php if ( 'post' === $row['object_type'] && (int) $row['object_id'] > 0 ) : ?>
								<?php $link = get_edit_post_link( (int) $row['object_id'] ); ?>
								<?php if ( $link ) : ?>
									· <a href="<?php echo esc_url( $link ); ?>"><?php esc_html_e( 'View', 'leadmaker-connector' ); ?></a>
								<?php endif; ?>
							<?php endif; ?>
						</td>
					</tr>
				<?php endforeach; ?>
			</tbody>
		</table>
		<?php
	}
}
