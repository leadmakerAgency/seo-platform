<?php
/**
 * Runs one WP-CLI command inside WordPress Playground and prints its output
 * between markers. The command comes from the LMC_WP_ARGS constant, split on "|".
 * Started by bin/playground.mjs (runWpCli) after a blueprint with a wp-cli step,
 * which puts wp-cli.phar and Playground's overrides in /tmp.
 *
 * @package LeadMaker\Connector
 */

// phpcs:disable -- test harness, not shipped.

putenv( 'SHELL_PIPE=0' );
$GLOBALS['argv'] = array_merge(
	array( '/tmp/wp-cli.phar', '--path=/wordpress', '--require=/tmp/playground-wp-cli-overrides.php' ),
	explode( '|', LMC_WP_ARGS )
);
$_SERVER['argv'] = $GLOBALS['argv'];
$_SERVER['argc'] = count( $GLOBALS['argv'] );

define( 'STDIN', fopen( 'php://memory', 'rb' ) );
define( 'STDOUT', fopen( 'php://stdout', 'wb' ) );
define( 'STDERR', fopen( 'php://stderr', 'wb' ) );

echo "LMC_WP_BEGIN\n";
register_shutdown_function(
	static function () {
		echo "\nLMC_WP_END\n";
	}
);
require '/tmp/wp-cli.phar';
