package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para Mensajería Directa Contextual Privada (public.direct_messages — RN05, RF07).
 */
public class DirectMessage {
    private UUID id;
    private UUID courseId;
    private UUID senderId;
    private UUID receiverId;
    private String messageText;
    private boolean isRead;
    private OffsetDateTime sentAt;

    public DirectMessage() {}

    public DirectMessage(UUID id, UUID courseId, UUID senderId, UUID receiverId, String messageText, boolean isRead) {
        this.id = id;
        this.courseId = courseId;
        this.senderId = senderId;
        this.receiverId = receiverId;
        this.messageText = messageText;
        this.isRead = isRead;
        this.sentAt = OffsetDateTime.now();
    }

    public void markAsRead() {
        this.isRead = true;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getCourseId() { return courseId; }
    public void setCourseId(UUID courseId) { this.courseId = courseId; }
    public UUID getSenderId() { return senderId; }
    public void setSenderId(UUID senderId) { this.senderId = senderId; }
    public UUID getReceiverId() { return receiverId; }
    public void setReceiverId(UUID receiverId) { this.receiverId = receiverId; }
    public String getMessageText() { return messageText; }
    public void setMessageText(String messageText) { this.messageText = messageText; }
    public boolean isRead() { return isRead; }
    public void setRead(boolean read) { isRead = read; }
    public OffsetDateTime getSentAt() { return sentAt; }
    public void setSentAt(OffsetDateTime sentAt) { this.sentAt = sentAt; }
}

