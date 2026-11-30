/* LeadMaker Connector admin page: tidy the code field as people type or paste. */
( function () {
	'use strict';

	// Forms that need a confirmation (Disconnect).
	Array.prototype.forEach.call( document.querySelectorAll( 'form[data-lmc-confirm]' ), function ( form ) {
		form.addEventListener( 'submit', function ( event ) {
			if ( ! window.confirm( form.getAttribute( 'data-lmc-confirm' ) ) ) {
				event.preventDefault();
			}
		} );
	} );

	var field = document.getElementById( 'lmc-code' );
	if ( ! field ) {
		return;
	}

	function format( value ) {
		var clean = String( value ).toUpperCase().replace( /[^A-Z0-9]/g, '' );
		if ( clean.indexOf( 'LMC' ) === 0 ) {
			clean = clean.slice( 3 );
		}
		clean = clean.slice( 0, 8 );
		if ( ! clean ) {
			return '';
		}
		return 'LMC-' + clean.slice( 0, 4 ) + ( clean.length > 4 ? '-' + clean.slice( 4 ) : '' );
	}

	field.addEventListener( 'blur', function () {
		field.value = format( field.value );
	} );

	field.addEventListener( 'paste', function () {
		window.setTimeout( function () {
			field.value = format( field.value );
		}, 0 );
	} );
}() );
