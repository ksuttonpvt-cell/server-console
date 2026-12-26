// The self-restart test again, with servers started the old way (as children of the console).
'use strict';
process.env.MCD_NO_KEEPER = '1';
require('./selfrestart');
