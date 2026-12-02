package com.timecraft.chat.controller;

import com.timecraft.chat.service.ChatService;
import com.timecraft.chat.service.ChatService.ChatRequest;
import com.timecraft.chat.service.ChatService.ChatResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/chat")
@RequiredArgsConstructor
public class ChatController {

    private final ChatService chatService;

    @PostMapping
    public ChatResponse chat(@RequestBody(required = false) ChatRequest request) {
        return chatService.reply(request);
    }
}
