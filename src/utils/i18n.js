const translations = {
  en: {
    // App
    appName: 'Dhalao Driver',
    // Auth
    login: 'Sign In', email: 'Email Address', password: 'Password',
    emailPlaceholder: 'driver@municipal.gov.in', passwordPlaceholder: 'Enter your password',
    loggingIn: 'Signing in...', invalidCredentials: 'Invalid email or password. Please try again.',
    noDriverProfile: 'No Driver Profile Found. Contact your administrator.',
    loginError: 'Login failed. Please check your connection.',
    // Nav
    home: 'Home', map: 'Map', history: 'History', profile: 'Profile',
    // Greetings
    goodMorning: 'Good Morning', goodAfternoon: 'Good Afternoon', goodEvening: 'Good Evening',
    // Home
    waitingForAssignment: 'Waiting for Assignment',
    waitingDesc: 'You will be notified when a new job is assigned.',
    todayJobs: "Today's Jobs", completedJobs: 'Completed', acceptanceRate: 'Acceptance Rate',
    currentStatus: 'Current Status', currentAssignment: 'Current Assignment',
    lastSync: 'Last Sync', goToTrip: 'View Trip',
    // Status
    available: 'Available', busy: 'Busy', offline: 'Offline',
    // History
    noHistory: 'No jobs yet.', historyTitle: 'Job History',
    date: 'Date', time: 'Time', dhalaoName: 'Dhalao', status: 'Status',
    completed: 'Completed', pending: 'Pending', cancelled: 'Cancelled',
    inProgress: 'In Progress', expired: 'Expired', rejected: 'Rejected', accepted: 'Accepted',
    // Profile
    profileTitle: 'My Profile', phone: 'Phone', logout: 'Logout', loggingOut: 'Logging out...',
    language: 'Language', driverInfo: 'Driver Information', stats: 'Statistics',
    version: 'App Version', lastCompletedTrip: 'Last Completed Trip',
    // Map
    mapTitle: 'Live Map', yourLocation: 'Your Location', noGps: 'Waiting for GPS...',
    // Assignment Popup
    newAssignment: 'New Assignment', accept: 'Accept', reject: 'Reject',
    timeRemaining: 'Remaining', fillLevel: 'Fill Level', distance: 'Distance', eta: 'ETA',
    address: 'Address',
    // Active Trip / Verification
    activeTrip: 'Active Trip', openNavigation: 'Open Navigation',
    arrivedAtDhalao: 'ARRIVED AT DHALAO',
    collectionVerification: 'Collection Verification',
    uploadProofInstruction: 'Please upload a clear photograph of the emptied dhalao.',
    openCamera: 'Open Camera', chooseGallery: 'Choose From Gallery',
    uploading: 'Uploading...', notAtDhalao: 'You are not at the assigned Dhalao. Please move closer.',
    gpsUnavailable: 'GPS unavailable. Please enable location or wait for signal.',
    uploadFailed: 'Upload failed. Please try again.',
    queuedOffline: 'Offline: Photo queued for upload.',
    queuedOfflineDesc: 'Your photo is saved locally and will upload automatically when internet is restored.',
    photoUploaded: 'Photo Uploaded Successfully',
    collectionCompletedAction: 'COLLECTION COMPLETED', driverName: 'Driver Name',
    returnHomeSafely: 'Return to Dashboard',
    arrived: 'You have Arrived!', waitingForSensor: 'Waiting for Sensor Confirmation...',
    tripCompleted: 'Trip Completed!', sensorConfirmed: 'Sensor confirmed. Dhalao emptied.',
    returnHome: 'Returning to home in 5 seconds…',
    // History Detail
    tripDetails: 'Trip Details', location: 'Location', assignedAt: 'Assigned', completedAt: 'Completed',
    collectionProof: 'Collection Proof', uploadTime: 'Upload Time', verificationStatus: 'Status', gpsCoordinates: 'GPS Coordinates',
    // Connection
    connectionLost: 'Connection Lost — Trying to reconnect…', reconnected: '✓ Reconnected',
    // Common
    loading: 'Loading...', retry: 'Retry', error: 'Something went wrong', na: 'N/A',
    kmAway: 'km away', minutes: 'min',
  },
  hi: {
    // App
    appName: 'ढलाओ ड्राइवर',
    // Auth
    login: 'साइन इन करें', email: 'ईमेल पता', password: 'पासवर्ड',
    emailPlaceholder: 'driver@municipal.gov.in', passwordPlaceholder: 'अपना पासवर्ड दर्ज करें',
    loggingIn: 'साइन इन हो रहा है...', invalidCredentials: 'अमान्य ईमेल या पासवर्ड।',
    noDriverProfile: 'ड्राइवर प्रोफ़ाइल नहीं मिली। प्रशासक से संपर्क करें।',
    loginError: 'लॉगिन विफल। कनेक्शन जांचें।',
    // Nav
    home: 'होम', map: 'नक्शा', history: 'इतिहास', profile: 'प्रोफ़ाइल',
    // Greetings
    goodMorning: 'सुप्रभात', goodAfternoon: 'नमस्कार', goodEvening: 'शुभ संध्या',
    // Home
    waitingForAssignment: 'असाइनमेंट की प्रतीक्षा',
    waitingDesc: 'नया काम मिलने पर सूचित किया जाएगा।',
    todayJobs: 'आज के काम', completedJobs: 'पूर्ण', acceptanceRate: 'स्वीकृति दर',
    currentStatus: 'वर्तमान स्थिति', currentAssignment: 'वर्तमान काम',
    lastSync: 'अंतिम सिंक', goToTrip: 'यात्रा देखें',
    // Status
    available: 'उपलब्ध', busy: 'व्यस्त', offline: 'ऑफलाइन',
    // History
    noHistory: 'अभी तक कोई काम नहीं।', historyTitle: 'काम का इतिहास',
    date: 'तारीख', time: 'समय', dhalaoName: 'ढलाओ', status: 'स्थिति',
    completed: 'पूर्ण', pending: 'लंबित', cancelled: 'रद्द',
    inProgress: 'चालू', expired: 'समाप्त', rejected: 'अस्वीकृत', accepted: 'स्वीकृत',
    // Profile
    profileTitle: 'मेरी प्रोफ़ाइल', phone: 'फ़ोन', logout: 'लॉग आउट', loggingOut: 'लॉग आउट...',
    language: 'भाषा', driverInfo: 'ड्राइवर जानकारी', stats: 'आँकड़े',
    version: 'ऐप संस्करण', lastCompletedTrip: 'अंतिम पूर्ण यात्रा',
    // Map
    mapTitle: 'लाइव नक्शा', yourLocation: 'आपकी स्थिति', noGps: 'GPS की प्रतीक्षा...',
    // Assignment Popup
    newAssignment: 'नया काम', accept: 'स्वीकार करें', reject: 'अस्वीकार करें',
    timeRemaining: 'शेष', fillLevel: 'भरा स्तर', distance: 'दूरी', eta: 'अनुमानित समय',
    address: 'पता',
    // Active Trip / Verification
    activeTrip: 'चालू यात्रा', openNavigation: 'नेविगेशन खोलें',
    arrivedAtDhalao: 'ढलाओ पर पहुँच गए',
    collectionVerification: 'संग्रहण सत्यापन',
    uploadProofInstruction: 'कृपया खाली किए गए ढलाओ की स्पष्ट तस्वीर अपलोड करें।',
    openCamera: 'कैमरा खोलें', chooseGallery: 'गैलरी से चुनें',
    uploading: 'अपलोड हो रहा है...', notAtDhalao: 'आप ढलाओ के पास नहीं हैं। कृपया और पास जाएं।',
    gpsUnavailable: 'GPS उपलब्ध नहीं है। कृपया स्थान सक्षम करें या सिग्नल की प्रतीक्षा करें।',
    uploadFailed: 'अपलोड विफल। कृपया पुनः प्रयास करें।',
    queuedOffline: 'ऑफ़लाइन: तस्वीर कतार में है।',
    queuedOfflineDesc: 'तस्वीर स्थानीय रूप से सहेजी गई है। इंटरनेट आने पर यह अपने आप अपलोड हो जाएगी।',
    photoUploaded: 'तस्वीर सफलतापूर्वक अपलोड हुई',
    collectionCompletedAction: 'संग्रहण पूर्ण', driverName: 'चालक का नाम',
    returnHomeSafely: 'डैशबोर्ड पर लौटें',
    arrived: 'आप पहुँच गए!', waitingForSensor: 'सेंसर की पुष्टि की प्रतीक्षा...',
    tripCompleted: 'यात्रा पूर्ण!', sensorConfirmed: 'सेंसर ने पुष्टि की। ढलाओ खाली हुआ।',
    returnHome: '5 सेकंड में होम पर वापस जा रहे हैं…',
    // History Detail
    tripDetails: 'यात्रा विवरण', location: 'स्थान', assignedAt: 'आवंटित', completedAt: 'पूर्ण',
    collectionProof: 'संग्रहण प्रमाण', uploadTime: 'अपलोड का समय', verificationStatus: 'स्थिति', gpsCoordinates: 'GPS निर्देशांक',
    // Connection
    connectionLost: 'कनेक्शन खो गया — पुनः कनेक्ट हो रहा है…', reconnected: '✓ पुनः कनेक्ट',
    // Common
    loading: 'लोड हो रहा है...', retry: 'पुनः प्रयास', error: 'कुछ गलत हो गया', na: 'उपलब्ध नहीं',
    kmAway: 'किमी दूर', minutes: 'मिनट',
  },
}

const STORAGE_KEY = 'dhalao_lang'
export const getSavedLanguage = () => localStorage.getItem(STORAGE_KEY) || 'en'
export const saveLanguage = (lang) => localStorage.setItem(STORAGE_KEY, lang)
export const t = (lang, key) => translations[lang]?.[key] ?? translations['en'][key] ?? key
export const LANGUAGES = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
]
export default translations
