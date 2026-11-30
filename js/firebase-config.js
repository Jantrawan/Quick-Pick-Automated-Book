/**
 * Quick-Pick Automated Book - Firebase Configuration & Initialization
 * Connected to Firebase project: quick-pick-automated-book
 */

const firebaseConfig = {
  apiKey: "AIzaSyCjpVn0BLn5Fs7Ou460TW6vcFaRG2YfdF0",
  authDomain: "quick-pick-automated-book.firebaseapp.com",
  projectId: "quick-pick-automated-book",
  storageBucket: "quick-pick-automated-book.firebasestorage.app",
  messagingSenderId: "143911430964",
  appId: "1:143911430964:web:a962bc6c1474a26c54d361"
};

let firebaseApp = null;
let firebaseAuth = null;
let firebaseDb = null;

if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      firebaseApp = firebase.initializeApp(firebaseConfig);
    } else {
      firebaseApp = firebase.app();
    }
    firebaseAuth = firebase.auth();
    firebaseDb = firebase.firestore();
    console.log('Firebase initialized successfully with project:', firebaseConfig.projectId);
  } catch (err) {
    console.warn('Firebase initialization warning:', err);
  }
}
