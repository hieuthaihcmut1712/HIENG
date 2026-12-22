package com.hie.hieng.vocabulary;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/exercises")
@CrossOrigin(origins = { "http://localhost:5173", "http://localhost:5174" })
public class ToeicLessonController {

	private static final MediaType AUDIO_MPEG = MediaType.parseMediaType("audio/mpeg");

	private void validateLessonId(int lessonId) {
		if (lessonId < 1 || lessonId > 50) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "lessonId must be between 1 and 50");
		}
	}

	@GetMapping(value = "/lessons/{lessonId}", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<String> getLesson(@PathVariable int lessonId) throws IOException {
		validateLessonId(lessonId);
		ClassPathResource resource = new ClassPathResource("data/lessons/lesson-" + lessonId + ".json");
		if (!resource.exists()) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Lesson data not found for lesson " + lessonId);
		}
		String json = resource.getContentAsString(StandardCharsets.UTF_8);
		return ResponseEntity.ok()
			.contentType(MediaType.APPLICATION_JSON)
			.cacheControl(CacheControl.noCache())
			.body(json);
	}

	@GetMapping("/lessons/{lessonId}/audio")
	public ResponseEntity<Resource> getLessonAudio(@PathVariable int lessonId) {
		validateLessonId(lessonId);
		String cdDir = lessonId <= 25 ? "CD1" : "CD2";
		int trackNum = lessonId <= 25 ? lessonId : lessonId - 25;
		String fileName = "TRACK " + trackNum + ".mp3";

		Path audioPath = resolveAudioPath(cdDir, fileName);
		if (audioPath == null || !Files.isRegularFile(audioPath)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Audio not found for lesson " + lessonId);
		}

		Resource resource = new FileSystemResource(audioPath);
		return ResponseEntity.ok()
			.contentType(AUDIO_MPEG)
			.header("Accept-Ranges", "bytes")
			.body(resource);
	}

	private Path resolveAudioPath(String cdDir, String fileName) {
		List<Path> candidates = List.of(
			Path.of("/app", cdDir, fileName),
			Path.of(".", cdDir, fileName),
			Path.of("..", cdDir, fileName)
		);
		for (Path candidate : candidates) {
			if (Files.isRegularFile(candidate)) {
				return candidate;
			}
		}
		return null;
	}
}
