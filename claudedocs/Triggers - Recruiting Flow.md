## 1️⃣ Application Received

Estado inicial: Application Received

Trigger (automático):  
 ⏱ 24 horas después de que el candidato aplica

Acción:

* Enviar email solicitando video (instrucciones \+ deadline \+ link de subida)

Cambio de estado automático al enviarse el correo:  
 ➡ Video Requested

---

## 2️⃣ Video Requested

Evento que dispara cambio:

* El candidato sube el video (form / plataforma / link validado)

Acción automática:

* Confirmación de recepción dentro del formulario

Cambio de estado automático:  
 ➡ Video Submitted

---

## 3️⃣ Video Submitted

* Video evaluado y calificado por la AI

Acción automática:

* Enviar alerta al Hiring Manager por Slack para su revisión

---

## 4️⃣ Hiring Manager Interview

Trigger al cambiar a este estado:

📩 Enviar email que incluya:

* Nombre del Hiring Manager

* Link de Calendly

* Instrucción: agendar dentro de los 5 días hábiles siguientes

---

Evento posterior:

* Hiring Manager completa entrevistas

* Selecciona finalistas

Acción manual del HM:  
 ➡ Cambiar solo a los finalistas a Business Case

---

## 5️⃣ Business Case

Trigger al cambiar a este estado:

📩 Enviar email con:

* Documento o link del Business Case

* Deadline específico de 72 horas

* Confirmación de que será citado a panel la semana siguiente

---

Evento posterior:

* Presentación ante HM \+ stakeholders

* Definición de 1–2 finalistas

Acción manual del HM:  
 ➡ Cambiar solo a los finalistas a CHRO Interview (máximo 2 candidatos)

---

## 6️⃣ CHRO Interview

Trigger automático al cambiar estado:

📩 Email con:

* Mensaje personalizado

* Calendly de la CHRO

* Instrucción clara de agendar en los siguientes 3 días hábiles

---

## 7️⃣ Hired

Trigger automático:

* Iniciar proceso de Background Check

---

## 8️⃣ Rejected (Puede ocurrir en cualquier etapa)

Trigger automático:

📩 Email de:

* Sign off del proceso

**Si no cumplen SLA → auto reminder diario → si no responden → auto move a “rejected”.**

**Adicional:**

* Reminder automático 24h antes de cada deadline para los candidatos  
* Alerta automática 24h antes de que un candidato vaya a auto move a “rejected” para el HM