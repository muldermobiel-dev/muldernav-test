/* PHP front controller works with Apache, Nginx and hosts without rewrite rules. */
(() => {
  'use strict';
  const nativeFetch=window.fetch.bind(window);
  window.fetch=function(input,options){
    if(typeof input==='string'||input instanceof URL){
      const url=new URL(input,location.href);
      if(url.origin===location.origin&&url.pathname.startsWith('/api/')&&url.pathname!=='/api/index.php'){
        const route=url.pathname.slice(5);url.pathname='/api/index.php';url.searchParams.set('route',route);input=url.href;
      }
    }
    return nativeFetch(input,options);
  };
})();
