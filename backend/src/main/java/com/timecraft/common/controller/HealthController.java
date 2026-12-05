package com.timecraft.common.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

/**
 * Lightweight public liveness endpoint for UptimeRobot and load balancer health pings.
 * Intentionally avoids database or cache queries so responses return in milliseconds.
 */
@RestController
public class HealthController {

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "status", "UP",
                "service", "timecraft",
                "timestamp", Instant.now().toString()
        ));
    }
}
