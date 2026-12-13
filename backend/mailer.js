"use strict";

const nodemailer = require("nodemailer");

function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

async function sendPasswordReset({ email, resetUrl }) {
  if (!isConfigured()) throw new Error("SMTP тохиргоо дутуу байна.");
  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD.replace(/\s/g, "") }
  });
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await transporter.sendMail({
    from: `Trendy <${from}>`,
    to: email,
    subject: "Trendy нууц үг сэргээх",
    text: `Нууц үгээ сэргээхийн тулд 30 минутын дотор энэ холбоосыг нээнэ үү:\n\n${resetUrl}\n\nХэрэв та хүсэлт гаргаагүй бол энэ имэйлийг үл тооно уу.`,
    html: `<p>Нууц үгээ сэргээхийн тулд 30 минутын дотор доорх холбоосыг нээнэ үү.</p><p><a href="${resetUrl}">Нууц үг сэргээх</a></p><p>Хэрэв та хүсэлт гаргаагүй бол энэ имэйлийг үл тооно уу.</p>`
  });
}

module.exports = { isConfigured, sendPasswordReset };
