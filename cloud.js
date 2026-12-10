/* CA Compass — Firebase Auth + Firestore cloud sync (optional).
   Loads only when window.CA_FIREBASE_CONFIG.enabled is true. */
(function () {
  'use strict';

  var cfg = window.CA_FIREBASE_CONFIG || {};
  var configEnabled = !!(cfg.enabled && cfg.apiKey && cfg.apiKey !== 'PASTE_API_KEY');
  var enabled = false;
  var app = null, auth = null, db = null;
  var currentUser = null;
  var currentRole = 'user';
  var profile = null;
  var unsubState = null;
  var saveTimer = null;
  var lastSavedJSON = '';
  var ready = false;
  var readyResolve;
  var readyPromise = new Promise(function (resolve) { readyResolve = resolve; });

  function markReady() { if (!ready) { ready = true; readyResolve(); } }

  function errMsg(e) {
    if (!e) return 'Unknown error';
    var code = e.code || '';
    var map = {
      'auth/invalid-email': 'Invalid email address.',
      'auth/user-not-found': 'No account found for this email.',
      'auth/wrong-password': 'Wrong password.',
      'auth/invalid-credential': 'Incorrect email or password.',
      'auth/email-already-in-use': 'This email is already registered.',
      'auth/weak-password': 'Password should be at least 6 characters.',
      'auth/too-many-requests': 'Too many attempts. Try again later.',
      'permission-denied': 'You do not have permission for this action.'
    };
    return map[code] || e.message || String(e);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Failed to load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function loadFirebase() {
    if (window.firebase && window.firebase.auth && window.firebase.firestore) return;
    var base = 'https://www.gstatic.com/firebasejs/10.12.2/';
    await loadScript(base + 'firebase-app-compat.js');
    await loadScript(base + 'firebase-auth-compat.js');
    await loadScript(base + 'firebase-firestore-compat.js');
  }

  function userDoc(uid) { return db.collection('users').doc(uid); }
  function stateDoc(uid) { return userDoc(uid).collection('app').doc('state'); }

  async function ensureUserDoc(user, name) {
    var ref = userDoc(user.uid);
    var snap = await ref.get();
    var base = {
      uid: user.uid,
      email: user.email || '',
      name: name || (snap.exists && snap.data().name) || (user.email ? user.email.split('@')[0] : 'User'),
      role: (snap.exists && snap.data().role) || 'user',
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdAt: (snap.exists && snap.data().createdAt) || firebase.firestore.FieldValue.serverTimestamp()
    };
    await ref.set(base, { merge: true });
    var out = (await ref.get()).data() || base;
    profile = out;
    currentRole = out.role || 'user';
    return out;
  }

  async function loadState() {
    if (!enabled || !currentUser) return null;
    var snap = await stateDoc(currentUser.uid).get();
    return snap.exists ? (snap.data().state || null) : null;
  }

  function subscribeState(cb) {
    if (!enabled || !currentUser) return function () {};
    if (unsubState) { unsubState(); unsubState = null; }
    unsubState = stateDoc(currentUser.uid).onSnapshot(function (snap) {
      if (!snap.exists) return;
      var data = snap.data() || {};
      if (data.state) cb(data.state, data);
    }, function (e) {
      console.warn('CA cloud snapshot error', e);
    });
    return function () { if (unsubState) { unsubState(); unsubState = null; } };
  }

  function saveState(state, options) {
    if (!enabled || !currentUser) return Promise.resolve();
    var opts = options || {};
    var json = JSON.stringify(state);
    if (!opts.force && json === lastSavedJSON) return Promise.resolve();
    var doSave = async function () {
      lastSavedJSON = json;
      await stateDoc(currentUser.uid).set({
        state: JSON.parse(json),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: currentUser.uid
      }, { merge: true });
    };
    if (opts.immediate) return doSave();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { doSave().catch(function (e) { console.warn('CA cloud save failed', e); }); }, opts.delay || 900);
    return Promise.resolve();
  }

  async function listUsers() {
    var snap = await db.collection('users').orderBy('email').get();
    return snap.docs.map(function (d) { return d.data(); });
  }

  async function setUserRole(uid, role) {
    if (!currentUser) throw new Error('Not signed in');
    if (currentRole !== 'admin') throw new Error('Admin only');
    role = ['admin', 'supervisor', 'user'].indexOf(role) >= 0 ? role : 'user';
    await userDoc(uid).set({ role: role, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), roleUpdatedBy: currentUser.uid }, { merge: true });
  }

  async function signUp(email, password, name) {
    var cred = await auth.createUserWithEmailAndPassword(String(email || '').trim(), String(password || ''));
    if (name) { try { await cred.user.updateProfile({ displayName: name }); } catch (e) {} }
    await ensureUserDoc(cred.user, name);
    return cred.user;
  }

  async function signIn(email, password) {
    var cred = await auth.signInWithEmailAndPassword(String(email || '').trim(), String(password || ''));
    await ensureUserDoc(cred.user);
    return cred.user;
  }

  async function signOut() {
    if (unsubState) { unsubState(); unsubState = null; }
    currentUser = null; currentRole = 'user'; profile = null; lastSavedJSON = '';
    return auth.signOut();
  }

  function init() {
    if (!configEnabled) { markReady(); return readyPromise; }
    return loadFirebase().then(function () {
      app = firebase.apps.length ? firebase.app() : firebase.initializeApp(cfg);
      auth = firebase.auth();
      db = firebase.firestore();
      try { db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) {}
      enabled = true;
      auth.onAuthStateChanged(async function (user) {
        currentUser = user;
        if (user) {
          try { await ensureUserDoc(user); } catch (e) { console.warn('ensureUserDoc failed', e); }
        } else {
          currentRole = 'user'; profile = null; if (unsubState) { unsubState(); unsubState = null; }
        }
        markReady();
        document.dispatchEvent(new CustomEvent('ca-auth-changed', { detail: { user: currentUser, role: currentRole, profile: profile } }));
      });
    }).catch(function (e) {
      console.error('CA cloud init failed', e);
      enabled = false;
      markReady();
      return readyPromise;
    });
  }

  window.CA_CLOUD = {
    enabled: function () { return enabled; },
    configured: function () { return configEnabled; },
    ready: function () { return readyPromise; },
    init: init,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    loadState: loadState,
    saveState: saveState,
    subscribeState: subscribeState,
    listUsers: listUsers,
    setUserRole: setUserRole,
    user: function () { return currentUser; },
    role: function () { return currentRole; },
    profile: function () { return profile; },
    isAdmin: function () { return currentRole === 'admin'; },
    isSupervisor: function () { return currentRole === 'admin' || currentRole === 'supervisor'; },
    errMsg: errMsg
  };
})();
