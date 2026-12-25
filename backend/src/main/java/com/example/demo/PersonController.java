package com.example.demo;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/people")
public class PersonController {

	// The JSON body the frontend sends: { "firstName": "...", "lastName": "..." }
	public record PersonRequest(String firstName, String lastName) {
	}

	private final PersonRepository repository;

	public PersonController(PersonRepository repository) {
		this.repository = repository;
	}

	@PostMapping
	public ResponseEntity<?> create(@RequestBody PersonRequest request) {
		if (isBlank(request.firstName()) || isBlank(request.lastName())) {
			return ResponseEntity.badRequest().body(new ErrorResponse("First name and last name are required"));
		}
		Person saved = repository.save(new Person(request.firstName().trim(), request.lastName().trim()));
		return ResponseEntity.status(HttpStatus.CREATED).body(saved);
	}

	@GetMapping
	public List<Person> list() {
		return repository.findAll();
	}

	public record ErrorResponse(String error) {
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}

}
