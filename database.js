const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'db.json');

// Default initial data to seed the database
const defaultData = {
  users: [
    {
      id: "usr-patient1",
      email: "patient@email.com",
      password: "123456",
      name: "Lisa Patiënt",
      role: "patient"
    },
    {
      id: "usr-doc1",
      email: "admin@clinic.com",
      password: "123456",
      name: "Dr. Amrita Ramdin",
      role: "doctor",
      clinicId: "clinic-gp",
      doctorId: "doc-ramdin"
    },
    {
      id: "usr-ins1",
      email: "insurance@health.com",
      password: "123456",
      name: "SZF Verzekeringen Agency",
      role: "insurance"
    }
  ],
  clinics: [
    { id: "clinic-gp", name: "Huisarts / Algemene Geneeskunde", description: "Eerste aanspreekpunt voor al uw gezondheidsvragen." },
    { id: "clinic-cardio", name: "Cardiologie", description: "Gespecialiseerd in hart- en vaatziekten." },
    { id: "clinic-derma", name: "Dermatologie / Huidarts", description: "Behandeling van huid-, haar- en nagelaandoeningen." },
    { id: "clinic-gyn", name: "Gynaecologie", description: "Zorg voor de vrouwelijke voortplantingsorganen en zwangerschappen." },
    { id: "clinic-dentist", name: "Tandheelkunde", description: "Complete mondzorg en tandheelkundige behandelingen." }
  ],
  doctors: [
    {
      id: "doc-ramdin",
      name: "Dr. Amrita Ramdin",
      specialty: "Huisarts",
      clinicId: "clinic-gp",
      availability: {
        "Monday": ["09:00", "09:30", "10:00", "10:30", "11:00", "14:00", "14:30", "15:00"],
        "Tuesday": ["09:00", "09:30", "10:00", "10:30", "11:00", "14:00", "14:30", "15:00"],
        "Wednesday": ["09:00", "09:30", "10:00", "10:30", "11:00"],
        "Thursday": ["09:00", "09:30", "10:00", "10:30", "11:00", "14:00", "14:30", "15:00"],
        "Friday": ["09:00", "09:30", "10:00", "10:30", "11:00"]
      }
    },
    {
      id: "doc-karki",
      name: "Dr. S. Karkisokromo",
      specialty: "Cardiologie",
      clinicId: "clinic-cardio",
      availability: {
        "Monday": ["09:00", "10:00", "11:00"],
        "Wednesday": ["09:00", "10:00", "11:00", "14:00", "15:00"],
        "Friday": ["14:00", "15:00"]
      }
    },
    {
      id: "doc-dijk",
      name: "Dr. S. van Dijk",
      specialty: "Dermatologie",
      clinicId: "clinic-derma",
      availability: {
        "Tuesday": ["13:00", "13:30", "14:00", "14:30", "15:00"],
        "Thursday": ["10:00", "10:30", "11:00", "13:00", "13:30", "14:00", "14:30"]
      }
    },
    {
      id: "doc-wijn",
      name: "Dr. M. Wijngaarde",
      specialty: "Gynaecologie",
      clinicId: "clinic-gyn",
      availability: {
        "Monday": ["13:00", "13:30", "14:00", "14:30", "15:00"],
        "Wednesday": ["09:00", "09:30", "10:00", "10:30", "11:00"],
        "Thursday": ["13:00", "13:30", "14:00", "14:30", "15:00"]
      }
    },
    {
      id: "doc-cairo",
      name: "Dr. Michael Cairo",
      specialty: "Tandarts",
      clinicId: "clinic-dentist",
      availability: {
        "Tuesday": ["09:00", "10:00", "11:00", "14:00", "15:00"],
        "Friday": ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"]
      }
    }
  ],
  appointments: [
    {
      id: "apt-1",
      patientId: "usr-patient1",
      patientName: "Lisa Patiënt",
      doctorId: "doc-ramdin",
      doctorName: "Dr. Amrita Ramdin",
      specialty: "Huisarts",
      date: "2026-06-18",
      timeSlot: "09:30",
      reason: "Lichte symptomen van vermoeidheid.",
      status: "approved"
    },
    {
      id: "apt-2",
      patientId: "usr-patient1",
      patientName: "Lisa Patiënt",
      doctorId: "doc-wijn",
      doctorName: "Dr. M. Wijngaarde",
      specialty: "Gynaecologie",
      date: "2026-06-24",
      timeSlot: "13:00",
      reason: "Ik wil graag een reguliere controle inplannen.",
      status: "pending"
    }
  ],
  prescriptions: [
    {
      id: "rx-1",
      patientId: "usr-patient1",
      patientName: "Lisa Patiënt",
      doctorId: "doc-ramdin",
      doctorName: "Dr. Amrita Ramdin",
      date: "2026-06-12",
      medication: "Magnesium 400mg & Vitamin B12",
      dosage: "1 tablet per dag",
      instructions: "Innemen bij het ontbijt. Voldoende water drinken en rust nemen.",
      validUntil: "2026-09-12",
      sentToPharmacyName: "Apotheek Self-Reliance",
      photoData: null
    }
  ],
  reports: [
    {
      id: "rep-1",
      patientId: "usr-patient1",
      patientName: "Lisa Patiënt",
      doctorId: "doc-ramdin",
      doctorName: "Dr. Amrita Ramdin",
      date: "2026-06-12",
      content: "Patiënt vertoont lichte symptomen van vermoeidheid. Bloeddruk is normaal. Geadviseerd om rust te nemen en over twee weken terug te komen voor controle."
    }
  ],
  pharmacies: [
    { id: "phar-1", name: "Apotheek Self-Reliance", address: "Heerenstraat 14, Paramaribo", phone: "+597 472-888" },
    { id: "phar-2", name: "Apotheek Suriname Noord", address: "Anamoestraat 22, Paramaribo", phone: "+597 453-111" },
    { id: "phar-3", name: "Kuldipsingh Apotheek", address: "Gemenelandsweg 50, Paramaribo", phone: "+597 497-222" }
  ],
  dossierNotes: [
    {
      id: "dn-1",
      patientId: "usr-patient1",
      author: "SZF Verzekeringen Agent",
      date: "2026-06-13",
      note: "Polisstatus gevalideerd. Patiënt valt onder basisverzekering SZF-1 met volledige dekking voor consulten bij Dr. Amrita Ramdin."
    }
  ],
  chats: [
    {
      id: "msg-1",
      patientId: "usr-patient1",
      doctorId: "doc-ramdin",
      sender: "doctor",
      message: "Hallo Lisa, hoe gaat het vandaag met de voorgeschreven Magnesium-kuren?",
      timestamp: "2026-06-13T10:00:00Z"
    },
    {
      id: "msg-2",
      patientId: "usr-patient1",
      doctorId: "doc-ramdin",
      sender: "patient",
      message: "Hallo dokter, het helpt erg goed! Ik voel me al een stuk minder vermoeid.",
      timestamp: "2026-06-13T10:02:00Z"
    }
  ],
  questions: [
    {
      id: "q-1",
      patientId: "usr-patient1",
      patientName: "Lisa Patiënt",
      doctorId: "doc-ramdin",
      doctorName: "Dr. Amrita Ramdin",
      date: "2026-06-12",
      question: "Kan ik deze Magnesium tabletten ook innemen in combinatie met melkproducten?",
      answer: "Ja, dat kan wel, maar bij voorkeur neem je ze in met een glas water tijdens de maaltijd voor de beste opname.",
      answeredDate: "2026-06-12"
    }
  ],
  notificationPreferences: [
    {
      patientId: "usr-patient1",
      channels: ["email", "push"],
      reminderTime: "2" // 2 hours before
    }
  ]
};

// Ensure database file exists and is populated
function initDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2), 'utf8');
  } else {
    // If it exists, let's merge default collections that might be missing
    try {
      const dataStr = fs.readFileSync(DB_FILE, 'utf8');
      const data = JSON.parse(dataStr);
      let updated = false;
      Object.keys(defaultData).forEach(key => {
        if (!data[key]) {
          data[key] = defaultData[key];
          updated = true;
        }
      });
      if (updated) {
        fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
      }
    } catch (err) {
      fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2), 'utf8');
    }
  }
}

// Read whole DB
function readData() {
  initDB();
  try {
    const dataStr = fs.readFileSync(DB_FILE, 'utf8');
    return JSON.parse(dataStr);
  } catch (err) {
    console.error("Error reading database file, resetting to defaults", err);
    return defaultData;
  }
}

// Write whole DB
function writeData(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error("Error writing database file", err);
    return false;
  }
}

const db = {
  // Read collections
  getCollection: (name) => {
    const data = readData();
    return data[name] || [];
  },

  // Save item in collection
  saveItem: (collectionName, item) => {
    const data = readData();
    if (!data[collectionName]) {
      data[collectionName] = [];
    }
    
    const index = data[collectionName].findIndex(i => i.id === item.id);
    if (index !== -1) {
      data[collectionName][index] = { ...data[collectionName][index], ...item };
    } else {
      data[collectionName].push(item);
    }
    
    writeData(data);
    return item;
  },

  // Delete item from collection
  deleteItem: (collectionName, id) => {
    const data = readData();
    if (!data[collectionName]) return false;
    
    const lenBefore = data[collectionName].length;
    data[collectionName] = data[collectionName].filter(i => i.id !== id);
    
    if (data[collectionName].length < lenBefore) {
      writeData(data);
      return true;
    }
    return false;
  },

  // Helper to generate IDs
  generateId: (prefix) => {
    return `${prefix}-${Math.random().toString(36).substr(2, 9)}`;
  }
};

module.exports = db;
