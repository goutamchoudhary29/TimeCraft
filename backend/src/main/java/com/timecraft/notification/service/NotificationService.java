package com.timecraft.notification.service;

import com.timecraft.authentication.entity.User;
import com.timecraft.common.dto.PageResponse;
import com.timecraft.config.AppProperties;
import com.timecraft.exception.ResourceNotFoundException;
import com.timecraft.notification.entity.EmailLog;
import com.timecraft.notification.entity.Notification;
import com.timecraft.notification.repository.EmailLogRepository;
import com.timecraft.notification.repository.NotificationRepository;
import com.timecraft.order.entity.Order;
import com.timecraft.order.service.InvoicePdfService;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Manages customer in-app notifications and outbound HTML emails with persistent delivery logs.
 * Dispatches transactional emails over HTTPS via Brevo API ({@code https://api.brevo.com/v3/smtp/email})
 * so Render Free Tier deployments never block on outbound SMTP ports, with safe fallback logging.
 * Sensitive tokens are never stored in email_logs (only template name, subject and status).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final EmailLogRepository emailLogRepository;
    private final InvoicePdfService invoicePdfService;
    private final JavaMailSender mailSender;
    private final AppProperties properties;
    private final Environment environment;
    private volatile RestClient restClient;

    private RestClient getRestClient() {
        RestClient client = this.restClient;
        if (client == null) {
            SimpleClientHttpRequestFactory rf = new SimpleClientHttpRequestFactory();
            rf.setConnectTimeout((int) Duration.ofSeconds(8).toMillis());
            rf.setReadTimeout((int) Duration.ofSeconds(12).toMillis());
            client = RestClient.builder().requestFactory(rf).build();
            this.restClient = client;
        }
        return client;
    }

    public record NotificationDto(
            Long id,
            String type,
            String title,
            String message,
            String link,
            boolean read,
            Instant createdAt
    ) {
        public static NotificationDto from(Notification n) {
            return new NotificationDto(n.getId(), n.getType(), n.getTitle(),
                    n.getMessage(), n.getLink(), n.isRead(), n.getCreatedAt());
        }
    }

    @Transactional
    public void createNotification(User user, String type, String title, String message, String link) {
        Notification notification = Notification.builder()
                .user(user)
                .type(type)
                .title(title)
                .message(message)
                .link(link)
                .build();
        notificationRepository.save(notification);
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationDto> listForUser(Long userId, Pageable pageable) {
        return PageResponse.of(notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable),
                NotificationDto::from);
    }

    @Transactional(readOnly = true)
    public long countUnread(Long userId) {
        return notificationRepository.countByUserIdAndReadAtIsNull(userId);
    }

    @Transactional
    public NotificationDto markRead(Long userId, Long notificationId) {
        Notification n = notificationRepository.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification", notificationId));
        if (n.getReadAt() == null) {
            n.setReadAt(Instant.now());
            n = notificationRepository.save(n);
        }
        return NotificationDto.from(n);
    }

    @Transactional
    public boolean sendVerificationOtpEmail(User user, String otp) {
        if (properties.mail().logLinks()) {
            log.info("[DEV MAIL] Email verification OTP for {}: {}", user.getEmail(), otp);
        }
        String verifyUrl = properties.frontendBaseUrl() + "/verify-otp?email=" + user.getEmail();
        String html = buildEmailHtml(
                "Your TimeCraft Verification Code",
                "Welcome to TimeCraft, " + escape(user.getFirstName()) + ".",
                "Use the 6-digit verification code below to activate your account. This code expires in 10 minutes:<br><br>"
                        + "<div style=\"font-size:32px;letter-spacing:10px;font-weight:700;color:#1A1A1A;background:#F0EFEA;"
                        + "padding:16px 24px;text-align:center;border:1px solid #E5E2DC;font-family:monospace;\">"
                        + escape(otp) + "</div>",
                "Enter Verification Code",
                verifyUrl
        );
        return dispatchEmail(user, user.getEmail(), "Your TimeCraft verification code: " + otp, "EMAIL_VERIFICATION_OTP", html, "USER", user.getId());
    }

    @Transactional
    public boolean sendPasswordResetOtpEmail(User user, String otp) {
        if (properties.mail().logLinks()) {
            log.info("[DEV MAIL] Password reset OTP for {}: {}", user.getEmail(), otp);
        }
        String resetUrl = properties.frontendBaseUrl() + "/pages/reset-password.html?email=" + user.getEmail();
        String html = buildEmailHtml(
                "Reset Your TimeCraft Password",
                "Hello " + escape(user.getFirstName()) + ",",
                "Use this 6-digit security code to reset your TimeCraft password. Valid for 10 minutes:<br><br>"
                        + "<div style=\"font-size:32px;letter-spacing:10px;font-weight:700;color:#1A1A1A;background:#F0EFEA;"
                        + "padding:16px 24px;text-align:center;border:1px solid #E5E2DC;font-family:monospace;\">"
                        + escape(otp) + "</div>",
                "Reset Password",
                resetUrl
        );
        return dispatchEmail(user, user.getEmail(), "Your TimeCraft password reset code: " + otp, "PASSWORD_RESET_OTP", html, "USER", user.getId());
    }

    @Transactional
    public void sendVerificationEmail(User user, String rawToken) {
        String link = properties.frontendBaseUrl() + "/pages/login.html?verify=" + rawToken;
        if (properties.mail().logLinks()) {
            log.info("[DEV MAIL] Email verification link for {}: {}", user.getEmail(), link);
        }
        String html = buildEmailHtml(
                "Verify your TimeCraft email",
                "Welcome to TimeCraft, " + escape(user.getFirstName()) + ".",
                "Please confirm your email address within 24 hours to complete your profile.",
                "Verify Email",
                link
        );
        dispatchEmail(user, user.getEmail(), "Verify your TimeCraft account", "EMAIL_VERIFICATION", html, "USER", user.getId());
    }

    @Transactional
    public void sendPasswordResetEmail(User user, String rawToken) {
        String link = properties.frontendBaseUrl() + "/pages/reset-password.html?token=" + rawToken;
        if (properties.mail().logLinks()) {
            log.info("[DEV MAIL] Password reset link for {}: {}", user.getEmail(), link);
        }
        String html = buildEmailHtml(
                "Reset your TimeCraft password",
                "Hello " + escape(user.getFirstName()) + ",",
                "We received a request to reset your TimeCraft password. This link expires in 30 minutes.",
                "Reset Password",
                link
        );
        dispatchEmail(user, user.getEmail(), "Reset your TimeCraft password", "PASSWORD_RESET", html, "USER", user.getId());
    }

    @Transactional
    public void notifyOrderConfirmed(Order order) {
        createNotification(order.getUser(), "ORDER_CONFIRMED",
                "Order " + order.getOrderNumber() + " confirmed",
                "Your order of ₹" + order.getGrandTotal() + " (" + order.getPaymentMethod() + ") has been confirmed. Your tax invoice has been emailed.",
                "/pages/order-details.html?order=" + order.getOrderNumber());

        String link = properties.frontendBaseUrl() + "/pages/order-details.html?order=" + order.getOrderNumber();
        String invoiceHtml = invoicePdfService.buildHtmlInvoice(order, link, properties.frontendBaseUrl());
        byte[] pdfBytes = null;
        try {
            pdfBytes = invoicePdfService.generateInvoice(order);
        } catch (Exception ex) {
            log.warn("Could not generate PDF invoice attachment for order {}: {}", order.getOrderNumber(), ex.getMessage());
        }
        String pdfFilename = "TimeCraft-Invoice-" + order.getOrderNumber() + ".pdf";
        if (properties.mail().logLinks()) {
            log.info("[DEV MAIL] Order Invoice email prepared for {} (Order {}, Total ₹{}, PDF {} bytes)",
                    order.getCustomerEmail(), order.getOrderNumber(), order.getGrandTotal(),
                    pdfBytes != null ? pdfBytes.length : 0);
        }
        Resource inlineGif = resolveOrderConfirmedGif();
        dispatchEmailWithAttachment(order.getUser(), order.getCustomerEmail(),
                "TimeCraft Tax Invoice & Order Confirmation · " + order.getOrderNumber(),
                "ORDER_INVOICE_CONFIRMATION", invoiceHtml, "ORDER", order.getId(),
                pdfFilename, pdfBytes, "application/pdf",
                "orderConfirmedGif", inlineGif, "image/gif");
    }

    private Resource resolveOrderConfirmedGif() {
        ClassPathResource cp = new ClassPathResource("static/images/order-confirmed.gif");
        if (cp.exists()) {
            return cp;
        }
        FileSystemResource fsDev = new FileSystemResource("../frontend/images/order-confirmed.gif");
        if (fsDev.exists()) {
            return fsDev;
        }
        FileSystemResource fsRoot = new FileSystemResource("frontend/images/order-confirmed.gif");
        return fsRoot.exists() ? fsRoot : null;
    }

    @Transactional
    public void notifyPaymentFailed(Order order, String reason) {
        createNotification(order.getUser(), "PAYMENT_FAILED",
                "Payment unsuccessful for " + order.getOrderNumber(),
                "We could not complete your payment. You can retry before your reservation expires.",
                "/pages/order-details.html?order=" + order.getOrderNumber());

        String link = properties.frontendBaseUrl() + "/pages/order-details.html?order=" + order.getOrderNumber();
        String html = buildEmailHtml(
                "Payment unsuccessful · " + order.getOrderNumber(),
                "Hello " + escape(order.getCustomerName()) + ",",
                "Your payment attempt for order " + order.getOrderNumber() + " did not complete ("
                        + escape(reason != null ? reason : "declined") + ").",
                "Review Order",
                link
        );
        dispatchEmail(order.getUser(), order.getCustomerEmail(),
                "Payment unsuccessful · " + order.getOrderNumber(),
                "PAYMENT_FAILURE", html, "ORDER", order.getId());
    }

    @Transactional
    public void notifyOrderStatusChanged(Order order, String headline, String details) {
        createNotification(order.getUser(), "ORDER_STATUS",
                headline + " · " + order.getOrderNumber(),
                details,
                "/pages/order-details.html?order=" + order.getOrderNumber());

        String link = properties.frontendBaseUrl() + "/pages/order-details.html?order=" + order.getOrderNumber();
        String html = buildEmailHtml(headline, "Hello " + escape(order.getCustomerName()) + ",", details, "Track Order", link);
        dispatchEmail(order.getUser(), order.getCustomerEmail(),
                "TimeCraft · " + headline + " (" + order.getOrderNumber() + ")",
                "ORDER_STATUS_UPDATE", html, "ORDER", order.getId());
    }

    @Transactional
    public void notifyReturnAndRefund(User user, String subject, String title, String message, Long relatedId) {
        createNotification(user, "RETURN_REFUND", title, message, "/pages/orders.html");
        String link = properties.frontendBaseUrl() + "/pages/orders.html";
        String html = buildEmailHtml(title, "Hello " + escape(user.getFirstName()) + ",", message, "View Orders", link);
        dispatchEmail(user, user.getEmail(), "TimeCraft · " + subject, "RETURN_REFUND", html, "RETURN", relatedId);
    }

    private boolean dispatchEmail(User user, String recipient, String subject, String template,
                                  String html, String relatedType, Long relatedId) {
        return dispatchEmailWithAttachment(user, recipient, subject, template, html, relatedType, relatedId,
                null, null, null, null, null, null);
    }

    private boolean dispatchEmailWithAttachment(User user, String recipient, String subject, String template,
                                                String html, String relatedType, Long relatedId,
                                                String attachmentName, byte[] attachmentBytes, String attachmentMime,
                                                String inlineCid, Resource inlineResource, String inlineMime) {
        EmailLog logEntry = EmailLog.builder()
                .user(user)
                .recipient(recipient)
                .subject(subject)
                .template(template)
                .status("PENDING")
                .relatedType(relatedType)
                .relatedId(relatedId)
                .build();

        boolean mailEnabled = properties.mail().enabled() || properties.mail().brevoConfigured();
        if (!mailEnabled) {
            logEntry.setStatus("SKIPPED_DISABLED");
            emailLogRepository.save(logEntry);
            return false;
        }

        boolean sent = false;
        if (properties.mail().brevoConfigured()) {
            try {
                sendViaBrevo(recipient, subject, html, attachmentName, attachmentBytes);
                logEntry.setStatus("SENT");
                logEntry.setSentAt(Instant.now());
                sent = true;
            } catch (RestClientResponseException ex) {
                String responseBody = ex.getResponseBodyAsString();
                log.warn("Brevo HTTPS email delivery failed for {} ({}) - Status: {}, Response body: {}",
                        recipient, template, ex.getStatusCode(), responseBody);
                logEntry.setStatus("FAILED");
                String err = "HTTP " + ex.getStatusCode() + ": " + responseBody;
                logEntry.setErrorMessage(err.length() > 500 ? err.substring(0, 500) : err);
            } catch (Exception ex) {
                log.warn("Brevo HTTPS email delivery failed for {} ({}): {}", recipient, template, ex.getMessage());
                logEntry.setStatus("FAILED");
                String err = ex.getMessage();
                logEntry.setErrorMessage(err != null && err.length() > 500 ? err.substring(0, 500) : err);
            }
            emailLogRepository.save(logEntry);
            return sent;
        }

        // BREVO_API_KEY is unset: avoid blocking on SMTP in prod when no SMTP username is configured
        String mailHost = environment.getProperty("spring.mail.host", "");
        String mailUsername = environment.getProperty("spring.mail.username", "");
        boolean isProd = Arrays.asList(environment.getActiveProfiles()).contains("prod");
        boolean hasSmtpCreds = mailHost != null && !mailHost.isBlank()
                && !"localhost".equalsIgnoreCase(mailHost.trim())
                && mailUsername != null && !mailUsername.isBlank();

        if (!hasSmtpCreds || isProd) {
            log.warn("BREVO_API_KEY not configured; fallback logging email for {} ({}) subject='{}' without SMTP",
                    recipient, template, subject);
            logEntry.setStatus("FALLBACK_LOGGED");
            logEntry.setErrorMessage("BREVO_API_KEY missing; email logged cleanly without SMTP hang");
            emailLogRepository.save(logEntry);
            return false;
        }

        try {
            boolean hasAttachment = attachmentName != null && attachmentBytes != null && attachmentBytes.length > 0;
            boolean hasInline = inlineCid != null && inlineResource != null && inlineResource.exists();
            MimeMessage message = mailSender.createMimeMessage();
            int multipartMode = (hasAttachment || hasInline)
                    ? MimeMessageHelper.MULTIPART_MODE_MIXED_RELATED
                    : MimeMessageHelper.MULTIPART_MODE_NO;
            MimeMessageHelper helper = new MimeMessageHelper(message, multipartMode, StandardCharsets.UTF_8.name());
            helper.setFrom(properties.mail().from());
            helper.setTo(recipient);
            helper.setSubject(subject);
            helper.setText(html, true);
            if (hasInline) {
                helper.addInline(inlineCid, inlineResource, inlineMime != null ? inlineMime : "image/gif");
            }
            if (hasAttachment) {
                helper.addAttachment(attachmentName, new ByteArrayResource(attachmentBytes),
                        attachmentMime != null ? attachmentMime : "application/pdf");
            }
            mailSender.send(message);
            logEntry.setStatus("SENT");
            logEntry.setSentAt(Instant.now());
            sent = true;
        } catch (Exception ex) {
            log.warn("SMTP email delivery failed for {} ({}): {}", recipient, template, ex.getMessage());
            logEntry.setStatus("FAILED");
            String err = ex.getMessage();
            logEntry.setErrorMessage(err != null && err.length() > 500 ? err.substring(0, 500) : err);
        }
        emailLogRepository.save(logEntry);
        return sent;
    }

    private void sendViaBrevo(String recipient, String subject, String html,
                              String attachmentName, byte[] attachmentBytes) {
        String apiKey = properties.mail().effectiveBrevoApiKey();
        int keyLength = apiKey.length();
        String keyPrefix = keyLength >= 8 ? apiKey.substring(0, 8) : (keyLength > 0 ? apiKey : "[EMPTY]");
        log.info("[BREVO] Preparing dispatch to {}. API key length={}, prefix='{}...'", recipient, keyLength, keyPrefix);

        String apiUrl = properties.mail().effectiveBrevoApiUrl();
        String senderEmail = properties.mail().effectiveBrevoSenderEmail();
        String senderName = properties.mail().effectiveBrevoSenderName();

        // Brevo renders remote HTTPS images directly; rewrite cid:orderConfirmedGif to public HTTPS URL
        String baseUrl = properties.effectiveBaseUrl();
        String normalizedHtml = html != null
                ? html.replace("cid:orderConfirmedGif", baseUrl + "/images/order-confirmed.gif")
                : "";

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("sender", Map.of("name", senderName, "email", senderEmail));
        payload.put("to", List.of(Map.of("email", recipient)));
        payload.put("subject", subject);
        payload.put("htmlContent", normalizedHtml);
        if (attachmentName != null && attachmentBytes != null && attachmentBytes.length > 0) {
            payload.put("attachment", List.of(Map.of(
                    "name", attachmentName,
                    "content", Base64.getEncoder().encodeToString(attachmentBytes)
            )));
        }

        try {
            getRestClient()
                    .post()
                    .uri(apiUrl)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .header("api-key", apiKey)
                    .body(payload)
                    .retrieve()
                    .toBodilessEntity();
            log.info("Transactional email dispatched over HTTPS (Brevo API) to {}", recipient);
        } catch (RestClientResponseException ex) {
            String errorBody = ex.getResponseBodyAsString();
            log.error("Brevo API HTTP error: status={} {}, body='{}'. API key length={}, prefix='{}...'",
                    ex.getStatusCode(), ex.getStatusText(), errorBody, keyLength, keyPrefix);
            throw ex;
        } catch (Exception ex) {
            log.error("Brevo API call failed: {}. API key length={}, prefix='{}...'",
                    ex.getMessage(), keyLength, keyPrefix, ex);
            throw ex;
        }
    }

    private String buildEmailHtml(String heading, String greeting, String body, String ctaLabel, String ctaUrl) {
        return """
                <!DOCTYPE html>
                <html lang="en">
                <body style="margin:0;padding:28px 14px;background:#F4F1EA;color:#141311;font-family:'DM Sans',Helvetica,Arial,sans-serif;">
                  <div style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E2DC;">
                    <div style="background:#141311;padding:22px 34px;border-bottom:3px solid #B08D57;">
                      <div style="font-size:10px;letter-spacing:2.5px;color:#DFC28C;text-transform:uppercase;margin-bottom:4px;">Fine Horology · Client Concierge</div>
                      <div style="font-family:Georgia,serif;font-size:24px;letter-spacing:0.14em;text-transform:uppercase;color:#FAF9F6;">TIMECRAFT</div>
                    </div>
                    <div style="padding:32px 34px;">
                      <h1 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 14px;color:#141311;">%s</h1>
                      <p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#141311;">%s</p>
                      <p style="font-size:15px;line-height:1.65;color:#4A4945;margin:0 0 26px;">%s</p>
                      <p style="margin:0 0 28px;">
                        <a href="%s" style="display:inline-block;background:#141311;color:#FAF9F6;border:1px solid #B08D57;text-decoration:none;padding:12px 24px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;font-weight:600;">%s</a>
                      </p>
                      <div style="border-top:1px solid #E5E2DC;padding-top:18px;font-size:12px;color:#6E6B64;">
                        <div style="font-family:Georgia,serif;font-size:15px;color:#141311;">Goutam Gurjar</div>
                        <div style="font-size:10.5px;letter-spacing:1.4px;text-transform:uppercase;color:#B08D57;margin-bottom:6px;">Founder, TimeCraft</div>
                        TimeCraft Fine Horology · Complimentary insured delivery
                      </div>
                    </div>
                  </div>
                </body>
                </html>
                """.formatted(escape(heading), greeting, body, ctaUrl, escape(ctaLabel));
    }

    private static String escape(String input) {
        if (input == null) {
            return "";
        }
        return input.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }
}
