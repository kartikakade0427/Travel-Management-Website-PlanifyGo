// ====================== IMPORTS ======================
const express = require("express");
const mysql = require("mysql2");
const bodyParser = require("body-parser");
const cors = require("cors");
const multer = require("multer");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const twilio = require('twilio');

// ====================== APP SETUP ======================
const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ====================== MYSQL CONNECTION ======================
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "",      
  database: "travel_project" 
});

db.connect(err => {
  if (err) throw err;
  console.log("MySQL Connected...");
});

// ====================== GOOGLE GEMINI SETUP ======================
const genAI = new GoogleGenerativeAI("AIzaSyCHfOTc4cvyvq-lBs6etmzWrwuhmtOKreI"); 
const model = genAI.getGenerativeModel({ model: "gemini-pro" });
const visionModel = genAI.getGenerativeModel({ model: "gemini-pro-vision" });

// ====================== TWILIO SETUP ======================
const ACCOUNT_SID = 'AC9b5ed03afedb6060426c925002471e60';
const AUTH_TOKEN = '0371d788c20e277460524ab5109d787e';
const FROM_NUMBER = '+19733709550'; // Your Twilio phone number
const client = twilio(ACCOUNT_SID, AUTH_TOKEN); // Only declare once

// ====================== USER AUTH APIs ======================
// Register
app.post("/register", (req, res) => {
  const { name, email, password, confirm } = req.body;
  if (password !== confirm) return res.status(400).json({ error: "Passwords do not match" });

  const sql = "INSERT INTO users (name, email, password) VALUES (?, ?, ?)";
  db.query(sql, [name, email, password], (err, result) => {
    if (err) {
      if (err.code === "ER_DUP_ENTRY") return res.status(400).json({ error: "Email already exists" });
      return res.status(500).json({ error: "Database error" });
    }
    res.json({ message: "Registered successfully" });
  });
});

// Login
app.post("/login", (req, res) => {
  const { email, password } = req.body;
  const sql = "SELECT * FROM users WHERE email = ? AND password = ?";
  db.query(sql, [email, password], (err, results) => {
    if (err) return res.status(500).json({ error: "Database error" });
    if (results.length > 0) {
      res.json({ message: "Login successful", user: results[0] });
    } else {
      res.status(401).json({ error: "Invalid email or password" });
    }
  });
});

// ====================== CHATBOT APIs ======================
// Text chat
app.post("/chat", async (req, res) => {
  try {
    const { message } = req.body;
    const result = await model.generateContent(message);
    res.json({ reply: result.response.text() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Image chat
const upload = multer({ storage: multer.memoryStorage() });
app.post("/chat-image", upload.single("image"), async (req, res) => {
  try {
    const { message } = req.body;
    const image = {
      inlineData: {
        data: req.file.buffer.toString("base64"),
        mimeType: req.file.mimetype,
      },
    };
    const result = await visionModel.generateContent([message, image]);
    res.json({ reply: result.response.text() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ====================== BOOKING API ======================
app.post("/api/bookings", async (req, res) => {
  const { name, email, phone, package, travel_date, message } = req.body;

  const sql = "INSERT INTO bookings (name, email, phone, package, travel_date, message) VALUES (?, ?, ?, ?, ?, ?)";
  db.query(sql, [name, email, phone, package, travel_date, message], async (err, result) => {
    if (err) {
      console.error("Error saving booking:", err);
      return res.status(500).json({ error: "Failed to save booking" });
    }

    // ✅ Send SMS automatically after booking
    const smsMessage = `Hi ${name}, your booking for "${package}" on ${travel_date} is confirmed! Thank you for using PlanifyGo .`;
    try {
      const messageResp = await client.messages.create({
        body: smsMessage,
        from: FROM_NUMBER,
        to: phone
      });
      console.log("SMS sent successfully, SID:", messageResp.sid);
    } catch (smsErr) {
      console.error("Twilio SMS Error:", smsErr);
    }

    res.json({ success: true, message: "Booking saved successfully!", bookingId: result.insertId });
  });
});

// ====================== MANUAL SMS API ======================
app.post('/api/send-sms', async (req, res) => {
  const { mobile, message } = req.body;

  try {
    const messageResp = await client.messages.create({
      body: message,
      from: FROM_NUMBER,
      to: mobile
    });
    res.json({ success: true, sid: messageResp.sid });
  } catch (err) {
    console.error("Twilio Error:", err);
    res.status(500).json({ error: "Failed to send SMS" });
  }
});

// ====================== START SERVER ======================
const PORT = 5000;
app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
