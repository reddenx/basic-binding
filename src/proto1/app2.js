import router from './utils/index.js'
import Route from './utils/route.js'

import homeView from './views/index.js'
import aboutView from './views/about.js'

const routes = [
    new Route('home', '/', homeView)
    , new Route('about', '/about', aboutView)
];

router(routes);