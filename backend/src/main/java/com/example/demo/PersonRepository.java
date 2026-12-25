package com.example.demo;

import org.springframework.data.jpa.repository.JpaRepository;

// Spring Data generates the save/find queries for the people table
public interface PersonRepository extends JpaRepository<Person, Long> {
}
