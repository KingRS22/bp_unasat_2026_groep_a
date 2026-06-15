const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./database');
const PDFDocument = require('pdfkit');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
// Set higher limits for Base64 image upload payloads
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- Helper: Get weekday name from date string (YYYY-MM-DD) ---
function getWeekdayName(dateString) {
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const date = new Date(dateString);
  return weekdays[date.getDay()];
}

// ==================== AUTHENTICATION API ====================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email en wachtwoord zijn verplicht." });
  }

  const users = db.getCollection('users');
  const user = users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.password === password);

  if (!user) {
    return res.status(401).json({ error: "Onjuiste inloggegevens. Gebruik de demo-accounts." });
  }

  const sessionUser = { ...user };
  delete sessionUser.password;

  res.json({ message: "Inloggen succesvol", user: sessionUser });
});

// ==================== PATIENTS API ====================
app.get('/api/patients', (req, res) => {
  const users = db.getCollection('users');
  const patients = users.filter(u => u.role === 'patient');
  res.json(patients.map(p => ({ id: p.id, name: p.name, email: p.email })));
});

// ==================== CLINICS API ====================
app.get('/api/clinics', (req, res) => {
  res.json(db.getCollection('clinics'));
});

app.post('/api/clinics', (req, res) => {
  const { name, description } = req.body;
  if (!name) {
    return res.status(400).json({ error: "Kliniek naam is verplicht." });
  }

  const newClinic = {
    id: db.generateId('clinic'),
    name,
    description: description || ""
  };

  db.saveItem('clinics', newClinic);
  res.status(201).json(newClinic);
});

// ==================== DOCTORS API ====================
app.get('/api/doctors', (req, res) => {
  res.json(db.getCollection('doctors'));
});

app.post('/api/doctors', (req, res) => {
  const { name, specialty, clinicId, availability } = req.body;
  if (!name || !specialty || !clinicId) {
    return res.status(400).json({ error: "Naam, specialisme en kliniek zijn verplicht." });
  }

  const clinics = db.getCollection('clinics');
  const clinic = clinics.find(c => c.id === clinicId);
  if (!clinic) {
    return res.status(400).json({ error: "Geselecteerde kliniek bestaat niet." });
  }

  const defaultAvailability = availability || {
    "Monday": ["09:00", "10:00", "11:00", "14:00", "15:00"],
    "Wednesday": ["09:00", "10:00", "11:00", "14:00", "15:00"],
    "Friday": ["09:00", "10:00", "11:00"]
  };

  const newDoctor = {
    id: db.generateId('doc'),
    name,
    specialty,
    clinicId,
    availability: defaultAvailability
  };

  db.saveItem('doctors', newDoctor);

  const doctorEmail = `dr.${name.toLowerCase().replace(/[^a-z0-9]/g, '')}@clinic.com`;
  const newDoctorUser = {
    id: db.generateId('usr'),
    email: doctorEmail,
    password: "123456",
    name: name,
    role: "doctor",
    clinicId: clinicId,
    doctorId: newDoctor.id
  };
  db.saveItem('users', newDoctorUser);

  res.status(201).json({ doctor: newDoctor, credentials: { email: doctorEmail, password: "123456" } });
});

// ==================== DOCTOR AVAILABILITY SLOTS API ====================
app.get('/api/doctors/:id/availability', (req, res) => {
  const doctorId = req.params.id;
  const { date } = req.query;

  if (!date) {
    return res.status(400).json({ error: "Datum parameter (date) is verplicht." });
  }

  const doctors = db.getCollection('doctors');
  const doctor = doctors.find(d => d.id === doctorId);
  if (!doctor) {
    return res.status(404).json({ error: "Dokter niet gevonden." });
  }

  const weekday = getWeekdayName(date);
  const totalSlots = doctor.availability[weekday] || [];

  const appointments = db.getCollection('appointments');
  const bookedSlots = appointments
    .filter(apt => apt.doctorId === doctorId && apt.date === date && (apt.status === 'approved' || apt.status === 'pending'))
    .map(apt => apt.timeSlot);

  const availableSlots = totalSlots.filter(slot => !bookedSlots.includes(slot));

  res.json({
    weekday,
    totalSlots,
    bookedSlots,
    availableSlots
  });
});

// ==================== APPOINTMENTS API ====================
app.get('/api/appointments', (req, res) => {
  const { patientId, doctorId } = req.query;
  let appointments = db.getCollection('appointments');

  if (patientId) {
    appointments = appointments.filter(a => a.patientId === patientId);
  }
  if (doctorId) {
    appointments = appointments.filter(a => a.doctorId === doctorId);
  }

  res.json(appointments);
});

app.post('/api/appointments', (req, res) => {
  const { patientId, patientName, doctorId, date, timeSlot, reason } = req.body;
  if (!patientId || !patientName || !doctorId || !date || !timeSlot || !reason) {
    return res.status(400).json({ error: "Alle velden zijn verplicht." });
  }

  const doctors = db.getCollection('doctors');
  const doctor = doctors.find(d => d.id === doctorId);
  if (!doctor) {
    return res.status(400).json({ error: "Geselecteerde dokter bestaat niet." });
  }

  const weekday = getWeekdayName(date);
  const doctorSlots = doctor.availability[weekday] || [];
  if (!doctorSlots.includes(timeSlot)) {
    return res.status(400).json({ error: `Dokter is niet beschikbaar op ${weekday} om ${timeSlot}.` });
  }

  const appointments = db.getCollection('appointments');
  const alreadyBooked = appointments.some(
    apt => apt.doctorId === doctorId && apt.date === date && apt.timeSlot === timeSlot && (apt.status === 'approved' || apt.status === 'pending')
  );

  if (alreadyBooked) {
    return res.status(400).json({ error: "Dit tijdslot is al geboekt." });
  }

  const newAppointment = {
    id: db.generateId('apt'),
    patientId,
    patientName,
    doctorId,
    doctorName: doctor.name,
    specialty: doctor.specialty,
    date,
    timeSlot,
    reason,
    status: 'pending'
  };

  db.saveItem('appointments', newAppointment);
  res.status(201).json(newAppointment);
});

app.post('/api/appointments/:id/status', (req, res) => {
  const appointmentId = req.params.id;
  const { status, doctorReport } = req.body;

  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: "Status moet approved of rejected zijn." });
  }

  const appointments = db.getCollection('appointments');
  const appointment = appointments.find(a => a.id === appointmentId);
  if (!appointment) {
    return res.status(404).json({ error: "Afspraak niet gevonden." });
  }

  appointment.status = status;
  db.saveItem('appointments', appointment);

  if (status === 'approved' && doctorReport) {
    const newReport = {
      id: db.generateId('rep'),
      patientId: appointment.patientId,
      patientName: appointment.patientName,
      doctorId: appointment.doctorId,
      doctorName: appointment.doctorName,
      date: appointment.date,
      content: doctorReport
    };
    db.saveItem('reports', newReport);
  }

  res.json({ message: "Status bijgewerkt", appointment });
});

// ==================== PRESCRIPTIONS API ====================
app.get('/api/prescriptions', (req, res) => {
  const { patientId } = req.query;
  let prescriptions = db.getCollection('prescriptions');

  if (patientId) {
    prescriptions = prescriptions.filter(p => p.patientId === patientId);
  }

  res.json(prescriptions);
});

app.post('/api/prescriptions', (req, res) => {
  const { patientId, doctorId, medication, dosage, instructions, validUntil, photoData } = req.body;
  if (!patientId || !doctorId || !medication || !dosage || !instructions || !validUntil) {
    return res.status(400).json({ error: "Alle velden (inclusief geldigheid) zijn verplicht." });
  }

  const users = db.getCollection('users');
  const patient = users.find(u => u.id === patientId);
  if (!patient) {
    return res.status(400).json({ error: "Patiënt bestaat niet." });
  }

  const doctors = db.getCollection('doctors');
  const doctor = doctors.find(d => d.id === doctorId);
  if (!doctor) {
    return res.status(400).json({ error: "Dokter bestaat niet." });
  }

  const newPrescription = {
    id: db.generateId('rx'),
    patientId,
    patientName: patient.name,
    doctorId,
    doctorName: doctor.name,
    date: new Date().toISOString().split('T')[0],
    medication,
    dosage,
    instructions,
    validUntil,
    photoData: photoData || null,
    sentToPharmacyName: null
  };

  db.saveItem('prescriptions', newPrescription);
  res.status(201).json(newPrescription);
});

// Route prescription to pharmacy
app.post('/api/prescriptions/:id/send-to-pharmacy', (req, res) => {
  const prescriptionId = req.params.id;
  const { pharmacyId } = req.body;

  if (!pharmacyId) {
    return res.status(400).json({ error: "Kies a.u.b. een apotheek." });
  }

  const prescriptions = db.getCollection('prescriptions');
  const rx = prescriptions.find(p => p.id === prescriptionId);
  if (!rx) {
    return res.status(404).json({ error: "Recept niet gevonden." });
  }

  const pharmacies = db.getCollection('pharmacies');
  const pharmacy = pharmacies.find(p => p.id === pharmacyId);
  if (!pharmacy) {
    return res.status(400).json({ error: "Apotheek bestaat niet." });
  }

  rx.sentToPharmacyName = pharmacy.name;
  db.saveItem('prescriptions', rx);

  res.json({ message: `Recept succesvol verzonden naar ${pharmacy.name}.`, prescription: rx });
});

// Serve PDF
app.get('/api/prescriptions/:id/pdf', (req, res) => {
  const prescriptionId = req.params.id;
  const prescriptions = db.getCollection('prescriptions');
  const rx = prescriptions.find(p => p.id === prescriptionId);

  if (!rx) {
    return res.status(404).send("Recept niet gevonden.");
  }

  res.setHeader('Content-disposition', `attachment; filename=Recept_${rx.id}.pdf`);
  res.setHeader('Content-type', 'application/pdf');

  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(res);

  // Header Banner
  doc.rect(0, 0, 612, 100).fill('#115e59');
  doc.fillColor('#ffffff')
     .fontSize(22)
     .font('Helvetica-Bold')
     .text('CLINIBOOK SR MEDICAL CENTER', 50, 30);
  doc.fontSize(10)
     .font('Helvetica')
     .text('Paramaribo, Suriname | Tel: +597 123-4567 | info@clinibooksr.com', 50, 60);

  // Document Title
  doc.fillColor('#1e293b')
     .fontSize(18)
     .font('Helvetica-Bold')
     .text('OFFICIEEL MEDISCH RECEPT', 50, 130);

  // Expiration highlight
  doc.fontSize(10)
     .fillColor('#991b1b')
     .text(`GELDIG TOT: ${rx.validUntil || 'Onbepaald'}`, 400, 136, { align: 'right' });

  // Line
  doc.moveTo(50, 160)
     .lineTo(562, 160)
     .lineWidth(1)
     .strokeColor('#cbd5e1')
     .stroke();

  // Patient
  doc.rect(50, 180, 240, 90).fill('#f8fafc');
  doc.fillColor('#475569')
     .fontSize(10)
     .font('Helvetica-Bold')
     .text('PATIËNT DETAILS', 60, 190);
  doc.fillColor('#1e293b')
     .font('Helvetica')
     .text(`Naam: ${rx.patientName}`, 60, 210)
     .text(`Datum: ${rx.date}`, 60, 230)
     .text(`Recept Nr: ${rx.id}`, 60, 250);

  // Doctor
  doc.rect(322, 180, 240, 90).fill('#f8fafc');
  doc.fillColor('#475569')
     .font('Helvetica-Bold')
     .text('ARTS DETAILS', 332, 190);
  doc.fillColor('#1e293b')
     .font('Helvetica')
     .text(`Arts: ${rx.doctorName}`, 332, 210)
     .text(`Geldig tot: ${rx.validUntil || 'N.v.t.'}`, 332, 230)
     .text(`Recept Status: ${rx.sentToPharmacyName ? 'Verzonden naar Apo' : 'Lokaal'}`, 332, 250);

  // Content
  doc.fontSize(14)
     .fillColor('#1e293b')
     .font('Helvetica-Bold')
     .text('Voorgeschreven Medicatie & Dosering', 50, 300);

  doc.rect(50, 325, 512, 25).fill('#114e4a');
  doc.fillColor('#ffffff')
     .font('Helvetica-Bold')
     .fontSize(10)
     .text('Medicijn / Behandeling', 60, 332)
     .text('Dosering', 320, 332)
     .text('Instructie', 440, 332);

  doc.fillColor('#1e293b')
     .font('Helvetica')
     .fontSize(10)
     .text(rx.medication, 60, 365, { width: 240 })
     .text(rx.dosage, 320, 365, { width: 110 })
     .text(rx.instructions, 440, 365, { width: 110 });

  doc.rect(50, 350, 512, 100).strokeColor('#e2e8f0').stroke();

  // If there's an original photo attached
  if (rx.photoData) {
    doc.fontSize(9)
       .fillColor('#115e59')
       .font('Helvetica-Oblique')
       .text('* Dit recept heeft een originele geüploade foto-scan bijgevoegd in de database.', 50, 470);
  }

  // Barcode
  doc.fontSize(8)
     .font('Helvetica')
     .fillColor('#94a3b8')
     .text('SCAN VOOR APOTHEEK INTEGRATIE', 50, 520);
  
  let xOffset = 50;
  for(let i=0; i<30; i++) {
    let width = Math.random() > 0.4 ? (Math.random() > 0.7 ? 4 : 2) : 1;
    doc.rect(xOffset, 535, width, 30).fill('#1e293b');
    xOffset += width + (Math.random() > 0.6 ? 2 : 1);
  }
  doc.fontSize(8)
     .fillColor('#1e293b')
     .text(`*CB-${rx.id.toUpperCase()}*`, 50, 570);

  // Signature
  doc.moveTo(380, 550)
     .lineTo(540, 550)
     .lineWidth(1)
     .strokeColor('#94a3b8')
     .stroke();
  doc.fontSize(9)
     .fillColor('#64748b')
     .text('Handtekening medisch specialist', 395, 555);
  doc.fontSize(12)
     .font('Courier-Oblique')
     .fillColor('#0f172a')
     .text(rx.doctorName, 405, 535);

  // Footer
  doc.fontSize(8)
     .font('Helvetica')
     .fillColor('#94a3b8')
     .text('Dit is een officieel digitaal ondertekend document gegenereerd door CliniBook SR.', 50, 720, { align: 'center' });

  doc.end();
});

// ==================== PHARMACIES API ====================
app.get('/api/pharmacies', (req, res) => {
  res.json(db.getCollection('pharmacies'));
});

app.post('/api/pharmacies', (req, res) => {
  const { name, address, phone } = req.body;
  if (!name || !address || !phone) {
    return res.status(400).json({ error: "Alle velden (naam, adres, telefoon) zijn verplicht." });
  }

  const newPharmacy = {
    id: db.generateId('phar'),
    name,
    address,
    phone
  };

  db.saveItem('pharmacies', newPharmacy);
  res.status(201).json(newPharmacy);
});

// ==================== INSURANCE / DOSSIERS API ====================
app.get('/api/patients/:id/dossier', (req, res) => {
  const patientId = req.params.id;
  const users = db.getCollection('users');
  const patient = users.find(u => u.id === patientId && u.role === 'patient');

  if (!patient) {
    return res.status(404).json({ error: "Patiënt niet gevonden." });
  }

  const appointments = db.getCollection('appointments').filter(a => a.patientId === patientId);
  const prescriptions = db.getCollection('prescriptions').filter(p => p.patientId === patientId);
  const reports = db.getCollection('reports').filter(r => r.patientId === patientId);
  const dossierNotes = db.getCollection('dossierNotes').filter(d => d.patientId === patientId);

  res.json({
    patient: {
      id: patient.id,
      name: patient.name,
      email: patient.email
    },
    appointments,
    prescriptions,
    reports,
    dossierNotes
  });
});

app.post('/api/patients/:id/dossier/notes', (req, res) => {
  const patientId = req.params.id;
  const { author, note } = req.body;

  if (!note || !author) {
    return res.status(400).json({ error: "Auteur en notitie zijn verplicht." });
  }

  const newNote = {
    id: db.generateId('dn'),
    patientId,
    author,
    date: new Date().toISOString().split('T')[0],
    note
  };

  db.saveItem('dossierNotes', newNote);
  res.status(201).json(newNote);
});

// ==================== CHAT API (With timed Doctor replies!) ====================
app.get('/api/chats', (req, res) => {
  const { patientId, doctorId } = req.query;
  if (!patientId || !doctorId) {
    return res.status(400).json({ error: "patientId en doctorId zijn verplicht." });
  }

  const chats = db.getCollection('chats').filter(
    c => c.patientId === patientId && c.doctorId === doctorId
  );

  res.json(chats);
});

app.post('/api/chats', (req, res) => {
  const { patientId, doctorId, sender, message } = req.body;
  if (!patientId || !doctorId || !sender || !message) {
    return res.status(400).json({ error: "Alle chatvelden zijn verplicht." });
  }

  const newChatMsg = {
    id: db.generateId('msg'),
    patientId,
    doctorId,
    sender,
    message,
    timestamp: new Date().toISOString()
  };

  db.saveItem('chats', newChatMsg);

  // MOCK TELEMEDICINE REPLY:
  // If patient sent a message, simulate a doctor's answer after 1 second by writing it to the database
  if (sender === 'patient') {
    const doctorReplies = [
      "Bedankt voor uw bericht. Ik raad u aan uw voorgeschreven rust te nemen. Als de symptomen verergeren, neem dan direct contact op.",
      "Ik heb uw medische geschiedenis bekeken. De magnesiumdosering is optimaal. Mocht u buikklachten krijgen, neem ze dan tijdens het eten.",
      "Dat is een goede vraag. Neem de tabletten in met water, niet met melk of calciumrijke dranken om de opname niet te verhinderen.",
      "Ik zie dat uw volgende consult gepland staat. Mocht u tussentijds dringende klachten ervaren, kunt u de poli direct bellen.",
      "Ik adviseer u om uw bloeddruk morgenochtend opnieuw op te meten en de waarden hier in de chat door te geven."
    ];
    const randomReply = doctorReplies[Math.floor(Math.random() * doctorReplies.length)];

    const doctorReplyMsg = {
      id: db.generateId('msg'),
      patientId,
      doctorId,
      sender: 'doctor',
      message: `[Automatisch antwoord Dr. Ramdin]: ${randomReply}`,
      timestamp: new Date(Date.now() + 1000).toISOString()
    };
    
    // Save doctor reply too
    db.saveItem('chats', doctorReplyMsg);
  }

  res.status(201).json({ message: "Bericht opgeslagen" });
});

// ==================== Q&A API ====================
app.get('/api/questions', (req, res) => {
  const { patientId } = req.query;
  let questions = db.getCollection('questions');

  if (patientId) {
    questions = questions.filter(q => q.patientId === patientId);
  }

  res.json(questions);
});

app.post('/api/questions', (req, res) => {
  const { patientId, patientName, doctorId, question } = req.body;
  if (!patientId || !patientName || !doctorId || !question) {
    return res.status(400).json({ error: "Alle velden zijn verplicht." });
  }

  const doctors = db.getCollection('doctors');
  const doctor = doctors.find(d => d.id === doctorId);
  if (!doctor) {
    return res.status(400).json({ error: "Arts bestaat niet." });
  }

  const newQuestion = {
    id: db.generateId('q'),
    patientId,
    patientName,
    doctorId,
    doctorName: doctor.name,
    date: new Date().toISOString().split('T')[0],
    question,
    answer: null,
    answeredDate: null
  };

  db.saveItem('questions', newQuestion);
  res.status(201).json(newQuestion);
});

// ==================== NOTIFICATIONS / SETTINGS API ====================
app.get('/api/patients/:id/notification-preferences', (req, res) => {
  const patientId = req.params.id;
  const prefs = db.getCollection('notificationPreferences');
  const userPref = prefs.find(p => p.patientId === patientId) || {
    patientId,
    channels: ["email"],
    reminderTime: "2"
  };
  res.json(userPref);
});

app.post('/api/patients/:id/notification-preferences', (req, res) => {
  const patientId = req.params.id;
  const { channels, reminderTime } = req.body;

  const pref = {
    id: patientId, // keep unique per patient
    patientId,
    channels: channels || ["email"],
    reminderTime: reminderTime || "2"
  };

  db.saveItem('notificationPreferences', pref);
  res.json({ message: "Voorkeuren opgeslagen", preferences: pref });
});

// ==================== GENERAL REPORTS API ====================
app.get('/api/reports', (req, res) => {
  const appointments = db.getCollection('appointments');
  const doctors = db.getCollection('doctors');
  const clinics = db.getCollection('clinics');
  const prescriptions = db.getCollection('prescriptions');

  const totalAppointments = appointments.length;
  const approvedAppointments = appointments.filter(a => a.status === 'approved').length;
  const pendingAppointments = appointments.filter(a => a.status === 'pending').length;
  const rejectedAppointments = appointments.filter(a => a.status === 'rejected').length;

  const appointmentsPerDoctor = doctors.map(doc => {
    const count = appointments.filter(a => a.doctorId === doc.id).length;
    return {
      doctorId: doc.id,
      doctorName: doc.name,
      specialty: doc.specialty,
      count
    };
  });

  const clinicLoads = clinics.map(cli => {
    const docIds = doctors.filter(d => d.clinicId === cli.id).map(d => d.id);
    const count = appointments.filter(a => docIds.includes(a.doctorId)).length;
    return {
      clinicId: cli.id,
      clinicName: cli.name,
      count
    };
  });

  res.json({
    summary: {
      totalAppointments,
      approvedAppointments,
      pendingAppointments,
      rejectedAppointments,
      totalDoctors: doctors.length,
      totalClinics: clinics.length,
      totalPrescriptions: prescriptions.length
    },
    appointmentsPerDoctor,
    clinicLoads
  });
});

app.get('/api/reports/patient', (req, res) => {
  const { patientId } = req.query;
  if (!patientId) {
    return res.status(400).json({ error: "patientId parameter is verplicht." });
  }

  const reports = db.getCollection('reports');
  const patientReports = reports.filter(r => r.patientId === patientId);
  res.json(patientReports);
});

// Start listening
app.listen(PORT, () => {
  console.log(`CliniBook SR server running on port ${PORT}`);
  console.log(`Navigate to http://localhost:${PORT} in your web browser.`);
});
