const nodemailer = require('nodemailer');
const ejs = require('ejs');
const path = require('path');

// Create transporter
const createTransporter = () => {
    return nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS
        }
    });
};

// Send OTP email
const sendOTPEmail = async (email, username, otp) => {
    try {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            throw new Error('Email configuration is missing');
        }

        const transporter = createTransporter();

        // Render the EJS template
        const templatePath = path.join(__dirname, '../templates/otpEmail.ejs');
        const htmlContent = await ejs.renderFile(templatePath, {
            username: username,
            otp: otp
        });

        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: email,
            subject: 'E-Voting Account Verification',
            html: htmlContent
        };

        await transporter.sendMail(mailOptions);
        console.log('OTP email sent successfully to:', email);
        console.log('OTP ',otp);
    } catch (error) {
        console.error('Error sending OTP email:', error);
        throw new Error('Failed to send verification email: ' + error.message);
    }
};

module.exports = {
    sendOTPEmail
};
