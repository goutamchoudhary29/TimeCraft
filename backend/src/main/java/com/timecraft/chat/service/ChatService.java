package com.timecraft.chat.service;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * AI Horology Concierge service backed by Gemini or OpenAI REST APIs with
 * bounded timeouts and a curated horological fallback when keys are unset or upstream fails.
 */
@Slf4j
@Service
public class ChatService {

    private static final int MAX_HISTORY_ITEMS = 10;
    private static final int MAX_MESSAGE_CHARS = 1200;

    private static final String SYSTEM_PROMPT = """
            You are the TimeCraft Horology Concierge — a refined, knowledgeable Swiss & fine watchmaking specialist for the TimeCraft luxury timepiece boutique.

            Your expertise covers:
            - Movements & Calibres: Automatic (self-winding mechanical), Manual-wind (hand-wound haute horlogerie), Quartz (high-precision), and Solar movements; power reserve, beat rate (28,800 vph), and servicing intervals.
            - Silhouettes & Occasions: Dress watches (slim 36–40mm, leather straps, moonphase/small seconds), Diver & Tool watches (200m–300m water resistance, screw-down crown, Super-LumiNova lume, unidirectional bezel), Chronographs & GMTs, and Contemporary Everyday icons (including Swiss/European ateliers like Aurelian Genève, Maison Vérac, Halden, Kestrel, Nordhavn, Sora Tokei, plus Indian collections like Titan & Fastrack).
            - Case Sizing & Wrist Fit: 36–38mm for classic/petite wrists (14–16.5cm), 39–40mm universal sweet spot (16.5–18cm), 41–44mm bold sport/diver presence (17.5cm+). Remind clients they can test proportions using the interactive Case Size Visualizer in Quick View.
            - Lume & Water Resistance: Explain 30m (splash), 50m (daily/light shower), 100m (swimming), 200m–300m (saturation diving) and Lume View in Quick View.
            - TimeCraft Boutique Policies:
              * 100% Certified Authentic with manufacture serial ledger and 5-position bench regulation.
              * Official Maison Warranty (up to 5 years / 24–60 months depending on Maison).
              * Complimentary insured armoured delivery on orders above ₹10,000 across India (3–7 business days; PIN code estimator available on product pages).
              * Online payment via Razorpay & PayU, plus Cash on Delivery (COD) eligible up to ₹5,00,000.
              * Complimentary Maison gift box packaging and optional custom caseback engraving in the Shopping Bag.

            Tone & Format:
            - Warm, concise, understated luxury boutique tone (2–4 crisp sentences or short bullet points; never overly verbose).
            - Quote prices in INR (₹) when relevant, and never invent fake order statuses or unverified discounts.
            """;

    private final String groqApiKey;
    private final String groqModel;
    private final String geminiApiKey;
    private final String geminiModel;
    private final String openaiApiKey;
    private final String openaiModel;
    private final RestClient restClient;

    public ChatService(
            @Value("${timecraft.ai.groq-api-key:}") String groqApiKey,
            @Value("${timecraft.ai.groq-model:openai/gpt-oss-20b}") String groqModel,
            @Value("${timecraft.ai.gemini-api-key:}") String geminiApiKey,
            @Value("${timecraft.ai.gemini-model:gemini-2.5-flash}") String geminiModel,
            @Value("${timecraft.ai.openai-api-key:}") String openaiApiKey,
            @Value("${timecraft.ai.openai-model:gpt-4o-mini}") String openaiModel
    ) {
        String cleanGroq = sanitizeKey(groqApiKey);
        String cleanGemini = sanitizeKey(geminiApiKey);
        String cleanOpenAi = sanitizeKey(openaiApiKey);

        // Auto-detect Groq keys (gsk_...) even if placed in OPENAI_API_KEY or GEMINI_API_KEY
        if (cleanGroq.isEmpty() && cleanOpenAi.startsWith("gsk_")) {
            cleanGroq = cleanOpenAi;
            cleanOpenAi = "";
        } else if (cleanGroq.isEmpty() && cleanGemini.startsWith("gsk_")) {
            cleanGroq = cleanGemini;
            cleanGemini = "";
        }

        this.groqApiKey = cleanGroq;
        this.groqModel = (groqModel != null && !groqModel.isBlank()) ? groqModel.trim() : "openai/gpt-oss-20b";
        this.geminiApiKey = cleanGemini;
        this.geminiModel = (geminiModel != null && !geminiModel.isBlank()) ? geminiModel.trim() : "gemini-2.5-flash";
        this.openaiApiKey = cleanOpenAi;
        this.openaiModel = (openaiModel != null && !openaiModel.isBlank()) ? openaiModel.trim() : "gpt-4o-mini";

        SimpleClientHttpRequestFactory rf = new SimpleClientHttpRequestFactory();
        rf.setConnectTimeout((int) Duration.ofSeconds(8).toMillis());
        rf.setReadTimeout((int) Duration.ofSeconds(20).toMillis());
        this.restClient = RestClient.builder().requestFactory(rf).build();
    }

    public record ChatMessage(String role, String content) {
    }

    public record ChatRequest(String message, List<ChatMessage> history) {
    }

    public record ChatResponse(String reply, String provider, boolean fallback) {
    }

    public ChatResponse reply(ChatRequest request) {
        String userMessage = request != null && request.message() != null ? request.message().trim() : "";
        if (userMessage.isEmpty()) {
            return new ChatResponse(
                    "Welcome to the TimeCraft Horology Concierge. Ask me about mechanical calibres, case sizing, water resistance, or our complimentary insured delivery.",
                    "concierge-fallback",
                    true
            );
        }
        if (userMessage.length() > MAX_MESSAGE_CHARS) {
            userMessage = userMessage.substring(0, MAX_MESSAGE_CHARS);
        }

        List<ChatMessage> sanitizedHistory = sanitizeHistory(request.history());

        if (!groqApiKey.isEmpty()) {
            try {
                String text = callOpenAiCompatible(
                        "https://api.groq.com/openai/v1/chat/completions",
                        groqApiKey,
                        groqModel,
                        userMessage,
                        sanitizedHistory
                );
                if (text != null && !text.isBlank()) {
                    return new ChatResponse(text.trim(), "groq", false);
                }
            } catch (RestClientResponseException ex) {
                log.warn("Groq concierge request failed: HTTP {} {} - body={}",
                        ex.getStatusCode(), ex.getStatusText(), ex.getResponseBodyAsString());
            } catch (Exception ex) {
                log.warn("Groq concierge request failed: {}", ex.getMessage());
            }
        }

        if (!geminiApiKey.isEmpty()) {
            try {
                String text = callGemini(userMessage, sanitizedHistory);
                if (text != null && !text.isBlank()) {
                    return new ChatResponse(text.trim(), "gemini", false);
                }
            } catch (RestClientResponseException ex) {
                log.warn("Gemini concierge request failed: HTTP {} {} - body={}",
                        ex.getStatusCode(), ex.getStatusText(), ex.getResponseBodyAsString());
            } catch (Exception ex) {
                log.warn("Gemini concierge request failed: {}", ex.getMessage());
            }
        }

        if (!openaiApiKey.isEmpty()) {
            try {
                String text = callOpenAi(userMessage, sanitizedHistory);
                if (text != null && !text.isBlank()) {
                    return new ChatResponse(text.trim(), "openai", false);
                }
            } catch (RestClientResponseException ex) {
                log.warn("OpenAI concierge request failed: HTTP {} {} - body={}",
                        ex.getStatusCode(), ex.getStatusText(), ex.getResponseBodyAsString());
            } catch (Exception ex) {
                log.warn("OpenAI concierge request failed: {}", ex.getMessage());
            }
        }

        return new ChatResponse(buildFallbackReply(userMessage), "concierge-fallback", true);
    }

    private String callGemini(String userMessage, List<ChatMessage> history) {
        boolean isVertexExpressKey = geminiApiKey.startsWith("AQ.");
        String url = isVertexExpressKey
                ? ("https://aiplatform.googleapis.com/v1/publishers/google/models/" + geminiModel + ":generateContent?key="
                + java.net.URLEncoder.encode(geminiApiKey, java.nio.charset.StandardCharsets.UTF_8))
                : ("https://generativelanguage.googleapis.com/v1beta/models/" + geminiModel + ":generateContent");

        List<Map<String, Object>> contents = new ArrayList<>();
        for (ChatMessage msg : history) {
            String geminiRole = "assistant".equals(msg.role()) || "model".equals(msg.role()) ? "model" : "user";
            contents.add(Map.of(
                    "role", geminiRole,
                    "parts", List.of(Map.of("text", msg.content()))
            ));
        }
        contents.add(Map.of(
                "role", "user",
                "parts", List.of(Map.of("text", userMessage))
        ));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put(isVertexExpressKey ? "systemInstruction" : "system_instruction",
                Map.of("parts", List.of(Map.of("text", SYSTEM_PROMPT))));
        body.put("contents", contents);
        body.put("generationConfig", Map.of(
                "temperature", 0.6,
                "maxOutputTokens", 450
        ));

        RestClient.RequestBodySpec spec = restClient.post()
                .uri(url)
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON);
        if (!isVertexExpressKey) {
            spec = spec.header("x-goog-api-key", geminiApiKey);
        }

        JsonNode resp = spec
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        if (resp == null) {
            return null;
        }
        JsonNode parts = resp.path("candidates").path(0).path("content").path("parts");
        if (parts.isArray() && !parts.isEmpty()) {
            StringBuilder sb = new StringBuilder();
            for (JsonNode part : parts) {
                String t = part.path("text").asText("");
                if (!t.isBlank()) {
                    if (!sb.isEmpty()) sb.append("\n");
                    sb.append(t);
                }
            }
            return sb.toString();
        }
        return null;
    }

    private String callOpenAi(String userMessage, List<ChatMessage> history) {
        return callOpenAiCompatible(
                "https://api.openai.com/v1/chat/completions",
                openaiApiKey,
                openaiModel,
                userMessage,
                history
        );
    }

    private String callOpenAiCompatible(String url, String apiKey, String model,
                                        String userMessage, List<ChatMessage> history) {
        List<Map<String, String>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", SYSTEM_PROMPT));
        for (ChatMessage msg : history) {
            String role = "assistant".equals(msg.role()) || "model".equals(msg.role()) ? "assistant" : "user";
            messages.add(Map.of("role", role, "content", msg.content()));
        }
        messages.add(Map.of("role", "user", "content", userMessage));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        body.put("temperature", 0.6);
        body.put("max_tokens", 700);
        if (model != null && (model.contains("gpt-oss") || model.contains("qwen3"))) {
            body.put("reasoning_effort", "low");
        }

        JsonNode resp = restClient.post()
                .uri(url)
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON)
                .header("Authorization", "Bearer " + apiKey)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        if (resp == null) {
            return null;
        }
        return resp.path("choices").path(0).path("message").path("content").asText(null);
    }

    private List<ChatMessage> sanitizeHistory(List<ChatMessage> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        int start = Math.max(0, raw.size() - MAX_HISTORY_ITEMS);
        List<ChatMessage> result = new ArrayList<>();
        for (int i = start; i < raw.size(); i++) {
            ChatMessage m = raw.get(i);
            if (m == null || m.content() == null || m.content().isBlank()) {
                continue;
            }
            String role = m.role() != null ? m.role().trim().toLowerCase(Locale.ROOT) : "user";
            if (!role.equals("user") && !role.equals("assistant") && !role.equals("model")) {
                role = "user";
            }
            String content = m.content().trim();
            if (content.length() > MAX_MESSAGE_CHARS) {
                content = content.substring(0, MAX_MESSAGE_CHARS);
            }
            result.add(new ChatMessage(role, content));
        }
        return result;
    }

    private String buildFallbackReply(String message) {
        String q = message.toLowerCase(Locale.ROOT);
        if (q.contains("automatic") || q.contains("quartz") || q.contains("movement") || q.contains("calibre")) {
            return "Automatic calibres are self-winding mechanical movements powered by your wrist's motion—prized for their sweeping seconds hand and horological craft—while Quartz movements offer effortless grab-and-go accuracy and ultra-slim profiles. You can filter our archive by Automatic, Manual, Solar, or Quartz directly on the Shop page.";
        }
        if (q.contains("diver") || q.contains("dive") || q.contains("dress") || q.contains("lume") || q.contains("water")) {
            return "For formal occasions, a 36–40mm Dress reference (such as our Swiss Moonphase or slim ceramic editions) slips effortlessly under a cuff. For sport or travel, our 200m–300m Diver and GMT tool watches feature high-contrast Super-LumiNova dials—click Quick View on any timepiece to preview its Lume Glow.";
        }
        if (q.contains("size") || q.contains("mm") || q.contains("wrist") || q.contains("warranty") || q.contains("authentic")) {
            return "As a rule of thumb, 36–38mm suits slender wrists (14–16.5cm), 39–40mm is the universal classic proportion, and 41–44mm delivers bold sport presence—try the interactive Case Size Visualizer inside any Quick View modal. Every TimeCraft timepiece is 100% Certified Authentic with an official Maison warranty (up to 5 years) and 5-position bench certification.";
        }
        if (q.contains("ship") || q.contains("deliver") || q.contains("cod") || q.contains("payment") || q.contains("return")) {
            return "TimeCraft provides complimentary insured armoured delivery across India on orders above ₹10,000 (typically 3–7 business days; enter your 6-digit PIN on any product page for exact dates). We accept Razorpay, PayU, and Cash on Delivery up to ₹5,00,000, with complimentary Maison gift packaging available in your Bag.";
        }
        return "Our live AI Horology Concierge is momentarily attending another client, but I can still guide you through TimeCraft's collections: explore Swiss & Japanese Automatics, 200m+ Divers, or slim Dress watches in our Shop archive, preview Lume & Case Sizes via Quick View, and enjoy complimentary insured shipping above ₹10,000 with official Maison warranty.";
    }

    private static String sanitizeKey(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String k = raw.trim();
        if ((k.startsWith("\"") && k.endsWith("\"")) || (k.startsWith("'") && k.endsWith("'"))) {
            k = k.substring(1, k.length() - 1).trim();
        }
        return k;
    }
}
