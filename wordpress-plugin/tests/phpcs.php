<?php
/**
 * Runs PHPCS with phpcs-wpcs.xml inside WordPress Playground, using the PHPCS
 * and WPCS copies bundled with the Plugin Check plugin (installed by
 * blueprints/pcp.json). Prints a JSON report between markers.
 *
 * @package LeadMaker\Connector
 */

// phpcs:disable -- test harness, not shipped.

$GLOBALS['argv'] = array(
	'phpcs',
	'--standard=/lmc/phpcs-wpcs.xml',
	'--extensions=php',
	'--report=json',
	'--no-cache',
	'--exclude=Generic.PHP.Syntax', // shells out to php -l, impossible in Playground; the test matrix proves syntax.
	'--parallel=1',
	'-q',
	'/lmc/leadmaker-connector',
);
$_SERVER['argv'] = $GLOBALS['argv'];
$_SERVER['argc'] = count( $GLOBALS['argv'] );

define( 'STDIN', fopen( 'php://memory', 'rb' ) );
define( 'STDOUT', fopen( 'php://stdout', 'wb' ) );
define( 'STDERR', fopen( 'php://stderr', 'wb' ) );
define( 'PHP_CODESNIFFER_CBF', false );

echo "LMC_PHPCS_BEGIN\n";
register_shutdown_function(
	static function () {
		echo "\nLMC_PHPCS_END\n";
	}
);

$vendor = '/wordpress/wp-content/plugins/plugin-check/vendor/';
require $vendor . 'squizlabs/php_codesniffer/autoload.php';

$runner = new PHP_CodeSniffer\Runner();
$runner->runPHPCS();
