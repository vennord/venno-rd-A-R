self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(d.title||"VENNO writing session",{body:d.body||"Something new was placed",icon:"../cover-512.jpg"}))});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:"window"}).then(w=>{for(const c of w)if(c.url.startsWith(self.registration.scope)){c.postMessage("refresh");return c.focus()}return self.clients.openWindow(self.registration.scope)}))});
